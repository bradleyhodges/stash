import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

import pg from "pg";

import {
    migrateDatabase,
    migrationManifest,
} from "../../dist/database/scripts/migrations.mjs";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
    await client.connect();
    await migrateDatabase(client, {
        through: "0022-stripe-credential-envelope.sql",
    });
    const previous = (
        await client.query(
            "SELECT notify_email_resend_api_key FROM stash.instance_config",
        )
    ).rows[0].notify_email_resend_api_key;

    // Simulate a saved AES-GCM credential created by Stash before the new cipher.
    const nonce = randomBytes(12);
    const cipher = createCipheriv(
        "aes-256-gcm",
        Buffer.from(process.env.STASH_ENCRYPTION_KEY, "hex"),
        nonce,
    );
    cipher.setAAD(Buffer.from("@repo/crypto:v1:aes-256-gcm"));
    const ciphertext = Buffer.concat([
        cipher.update(
            JSON.stringify({
                purpose: "instance-config:stash_api_key",
                value: "synthetic-saved-key",
            }),
        ),
        cipher.final(),
    ]);
    const legacy = `v1.${nonce.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
    await client.query("UPDATE stash.instance_config SET stash_api_key=$1", [
        legacy,
    ]);
    await migrateDatabase(client);
    const require = createRequire(
        new URL("../../dist/database/scripts/migrations.mjs", import.meta.url),
    );
    const { decrypt } = await import(
        pathToFileURL(require.resolve("@repo/crypto")).href
    );
    const {
        rows: [row],
    } = await client.query(
        "SELECT stash_api_key, notify_email_resend_api_key FROM stash.instance_config",
    );
    assert.equal(row.notify_email_resend_api_key, previous);
    for (const [column, plaintext] of [
        ["stash_api_key", "synthetic-saved-key"],
        ["notify_email_resend_api_key", "synthetic-legacy-key"],
    ]) {
        assert.equal(row[column].slice(0, 3), "v2.");
        assert.deepEqual(JSON.parse(decrypt(row[column])), {
            purpose: `instance-config:${column}`,
            value: plaintext,
        });
    }
    await migrateDatabase(client);
    assert.deepEqual(
        (
            await client.query(
                "SELECT stash_api_key, notify_email_resend_api_key FROM stash.instance_config",
            )
        ).rows[0],
        row,
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.schema_migration",
            )
        ).rows[0].count,
        (await migrationManifest()).length,
    );
    // Reproduce a plaintext product key written by the old classification after 0003 ran.
    await client.query(
        "DELETE FROM stash.schema_migration WHERE name='0010-pro-product-key-secret.sql'",
    );
    await client.query(
        "UPDATE stash.instance_config SET stash_pro_product_key=$1",
        ["AAAAA-BBBBB-CCCCC-DDDDD-EEEEE"],
    );
    await migrateDatabase(client);
    const sealed = (
        await client.query(
            "SELECT stash_pro_product_key FROM stash.instance_config",
        )
    ).rows[0].stash_pro_product_key;
    assert.equal(sealed.slice(0, 3), "v2.");
    assert.deepEqual(JSON.parse(decrypt(sealed)), {
        purpose: "instance-config:stash_pro_product_key",
        value: "AAAAA-BBBBB-CCCCC-DDDDD-EEEEE",
    });
    await migrateDatabase(client);
    assert.equal(
        (
            await client.query(
                "SELECT stash_pro_product_key FROM stash.instance_config",
            )
        ).rows[0].stash_pro_product_key,
        sealed,
    );
} finally {
    await client.end();
}
