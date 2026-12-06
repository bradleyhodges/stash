import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";

import pg from "pg";

test("native ownership excludes other/deleted accounts and shared logo expiry stays bounded", async () => {
    assert.ok(
        process.env.DATABASE_URL,
        "DATABASE_URL is required for an isolated test database",
    );
    const originalUrl = process.env.DATABASE_URL;
    const admin = new pg.Client({ connectionString: originalUrl });
    const name = `stash_logo_test_${randomBytes(8).toString("hex")}`;
    let client: pg.Client | undefined;
    let closeDatabase: (() => Promise<void>) | undefined;

    await admin.connect();
    try {
        // Create a fresh database and never run fixture writes against the configured database.
        await admin.query(`CREATE DATABASE "${name}"`);
        const url = new URL(originalUrl);
        url.pathname = `/${name}`;
        client = new pg.Client({ connectionString: url.href });
        await client.connect();
        const { migrateDatabase } = await import(
            new URL(
                "../../../../packages/database/scripts/migrations.mjs",
                import.meta.url,
            ).href
        );
        await migrateDatabase(client, {
            through: "0025-backup-job-outcomes.sql",
        });
        const originalBytes = Buffer.alloc(24, 7);
        const oldHash = createHash("sha256")
            .update(originalBytes)
            .digest("hex");
        await client.query(`
            insert into stash.merchant(lookup_key, descriptor, identity)
            values ('legacy-logo', 'Verified artwork', '{}'),
                ('corrupt-logo', 'Bad artwork', '{"icon_source":"catalogue","catalogue_version":"test"}')`);
        await client.query(
            `
            insert into stash.merchant_logo(merchant_id, content, content_type, sha256, domain, expires_at)
            select id, $1, 'image/webp', case lookup_key when 'legacy-logo' then $2 else repeat('0',64) end,
                'fixture.invalid', 'infinity'
            from stash.merchant where lookup_key in ('legacy-logo', 'corrupt-logo')`,
            [originalBytes, oldHash],
        );
        await migrateDatabase(client);
        const upgraded = await client.query(`
            select m.id, m.lookup_key, m.identity->>'catalogue_version' as version,
                logo.content, logo.sha256, logo.sha512, logo.expires_at > now() as fresh
            from stash.merchant m join stash.merchant_logo logo on m.id=logo.merchant_id
            where m.lookup_key in ('legacy-logo', 'corrupt-logo') order by m.lookup_key`);
        const [corrupt, original] = upgraded.rows;
        assert.equal(corrupt.sha512, null);
        assert.equal(corrupt.fresh, false);
        assert.equal(corrupt.version, null);
        assert.equal(
            original.sha512,
            createHash("sha512").update(originalBytes).digest("hex"),
        );
        assert.equal(original.sha256, oldHash);
        assert.equal(original.fresh, true);
        assert.deepEqual(original.content, originalBytes);
        process.env.DATABASE_URL = url.href;
        const transactions = await import("@repo/database/transaction");
        closeDatabase = transactions.closeDatabase;
        const { readMerchantLogo } = await import(
            "@repo/database/merchants/logo-cache"
        );
        assert.equal(
            (await readMerchantLogo(original.id))?.sha512,
            original.sha512,
        );
        assert.equal(await readMerchantLogo(corrupt.id), null);
        const { ownedMerchantIdentity } = await import(
            "../../src/services/logos/merchant.js"
        );
        const { merchantCommand } = await import(
            "@repo/database/merchants/write"
        );

        await client.query(
            `INSERT INTO stash."user"(id,email,username) VALUES('logo-a','a@example.invalid','logo-a'),('logo-b','b@example.invalid','logo-b')`,
        );
        const connection = (
            await client.query(
                `INSERT INTO stash.user_redbark("user",remote_id) VALUES('logo-a','fixture') RETURNING id`,
            )
        ).rows[0].id;
        const account = (
            await client.query(
                `INSERT INTO stash.redbark_account("user",user_redbark_id,remote_id) VALUES('logo-a',$1,'fixture') RETURNING id`,
                [connection],
            )
        ).rows[0].id;
        const transaction = (
            await client.query(
                `INSERT INTO stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at) VALUES($1,$2,'fixture',$3,now(),now()) RETURNING merchant_id`,
                [
                    connection,
                    account,
                    JSON.stringify({
                        description: "PRIVATE CUSTOMER TRANSFER",
                        merchant_name: "PRIVATE CUSTOMER",
                        amount: { amount: -100, currency: "AUD" },
                    }),
                ],
            )
        ).rows[0];
        const merchantId = transaction.merchant_id;
        assert.ok(merchantId);
        await client.query(
            `UPDATE stash.merchant SET identity=$2 WHERE id=$1`,
            [
                merchantId,
                JSON.stringify({
                    brand: "Verified Brand",
                    domain: "example.com",
                    source: "openai",
                }),
            ],
        );
        const signal = AbortSignal.timeout(10_000);
        assert.equal(
            (await ownedMerchantIdentity("logo-a", merchantId, signal))?.brand,
            "Verified Brand",
        );
        assert.equal(
            await ownedMerchantIdentity("logo-b", merchantId, signal),
            null,
        );
        await client.query(
            `UPDATE stash.redbark_account SET deleted_at=now() WHERE id=$1`,
            [account],
        );
        assert.equal(
            await ownedMerchantIdentity("logo-a", merchantId, signal),
            null,
        );
        await client.query(
            `UPDATE stash.redbark_account SET deleted_at=null WHERE id=$1`,
            [account],
        );
        await client.query(
            `UPDATE stash.redbark_transaction SET deleted_at=now() WHERE merchant_id=$1`,
            [merchantId],
        );
        assert.equal(
            await ownedMerchantIdentity("logo-a", merchantId, signal),
            null,
        );
        await client.query(
            `UPDATE stash.redbark_transaction SET deleted_at=null WHERE merchant_id=$1`,
            [merchantId],
        );
        await client.query(
            `UPDATE stash.merchant SET identity=null WHERE id=$1`,
            [merchantId],
        );
        assert.equal(
            await ownedMerchantIdentity("logo-a", merchantId, signal),
            null,
            "Raw descriptor/name must not become a hash alias",
        );
        await client.query(
            `UPDATE stash.merchant SET identity=$2 WHERE id=$1`,
            [
                merchantId,
                JSON.stringify({
                    brand: "Unverified customer",
                    domain: null,
                    source: "manual",
                }),
            ],
        );
        assert.equal(
            await ownedMerchantIdentity("logo-a", merchantId, signal),
            null,
            "An unverified identity cannot become a shared hash alias",
        );

        // Exercise the production write path with a valid lease and a short upstream lifetime.
        const owner = randomUUID();
        await client.query(
            `UPDATE stash.merchant_enrichment_job SET stage='logo',state='processing',owner=$2,lease_until=now()+interval '1 minute' WHERE merchant_id=$1`,
            [merchantId, owner],
        );
        const bytes = Buffer.alloc(24, 1);
        await merchantCommand(owner, "logo", {
            id: merchantId,
            base64: bytes.toString("base64"),
            content_type: "image/webp",
            sha512: createHash("sha512").update(bytes).digest("hex"),
            domain: "example.com",
            cache_seconds: 120,
        });
        const lifetime = (
            await client.query(
                `SELECT sha256, sha512, extract(epoch FROM expires_at-fetched_at) AS seconds FROM stash.merchant_logo WHERE merchant_id=$1`,
                [merchantId],
            )
        ).rows[0];
        assert.ok(
            Number(lifetime.seconds) > 119 && Number(lifetime.seconds) <= 120,
        );
        assert.equal(lifetime.sha256, null);
        assert.equal(
            lifetime.sha512,
            createHash("sha512").update(bytes).digest("hex"),
        );
    } finally {
        await closeDatabase?.();
        process.env.DATABASE_URL = originalUrl;
        await client?.end();
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
