import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { merchantCommandSchema } from "@repo/shared/merchants/schemas";
import {
    acceptedCatalogueVersions,
    catalogueVersion,
    createMatcher,
    rules,
} from "@repo/txn-merchant";
import { icons } from "@repo/txn-merchant/icons";
import postgres from "postgres";
import { claimMerchant } from "../merchants/claim";
import {
    applyMerchantRules,
    bundledCatalogue,
    merchantRulesReady,
} from "../merchants/rules";
import { merchantInTransaction } from "../merchants/write";
import { commitPage } from "../redbark/pages";
import type { Transaction } from "../transaction";

// Provision the current migrated schema in an empty local merchant_rules_test database.
async function main() {
    const url = process.env.MERCHANT_TEST_DATABASE_URL;
    if (
        !url ||
        !["localhost", "127.0.0.1"].includes(new URL(url).hostname) ||
        new URL(url).pathname !== "/merchant_rules_test"
    )
        throw new Error(
            "MERCHANT_TEST_DATABASE_URL must name local merchant_rules_test",
        );
    const db = postgres(url, { max: 1, onnotice: () => {} });
    try {
        await db.begin(async (sql) => {
            assert.equal(
                Number(
                    (await sql`select count(*) as count from stash."user"`)[0]
                        .count,
                ),
                0,
                "Use an empty disposable schema",
            );
            await sql`insert into stash."user"(id,email,username) values('user-a','a@example.invalid','user-a'),('user-b','b@example.invalid','user-b')`;
            const [{ id: ownerA }] = await sql<
                { id: string }[]
            >`insert into stash.user_redbark("user",remote_id) values('user-a','source-a') returning id`;
            const [{ id: ownerB }] = await sql<
                { id: string }[]
            >`insert into stash.user_redbark("user",remote_id) values('user-b','source-b') returning id`;
            const [{ id: accountA }] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account("user",user_redbark_id,remote_id) values('user-a',${ownerA},'account') returning id`;
            const [{ id: accountB }] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account("user",user_redbark_id,remote_id) values('user-b',${ownerB},'account') returning id`;
            const insert = async (
                id: string,
                amount: number,
                owner = ownerA,
                description = "PAYPAL *APPLE.COM/BILL",
            ) => {
                await sql`insert into stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at) values(${owner},${owner === ownerA ? accountA : accountB},${id},${sql.json({ description, merchant_name: "PAYPAL", amount: { amount, currency: "AUD" } })},now(),now())`;
            };
            await insert("small", -1999);
            await insert("large", -20000);
            await insert("small", -1999, ownerB);
            const [original] = await sql<
                { merchant_id: string }[]
            >`select merchant_id from stash.redbark_transaction where remote_id='small' and user_redbark_id=${ownerA}`;
            assert.ok(original);
            assert.equal(
                await merchantRulesReady(
                    sql as Transaction,
                    original.merchant_id,
                ),
                false,
            );
            const leaseOwner = "a3557f60-d851-4928-94b8-50f206dbaac3";
            const claim = merchantCommandSchema.parse({ action: "claim" });
            assert.ok(claim.action === "claim");
            assert.equal(
                await claimMerchant(sql as Transaction, leaseOwner, claim),
                null,
            );
            const apple = rules.find((rule) => rule.id === "paypal-apple-bill");
            assert.ok(apple);
            const narrow = {
                ...apple,
                match: {
                    ...apple.match,
                    amount: { lt: "100" },
                    debit: true,
                },
            };
            const catalogue = {
                ...bundledCatalogue,
                version: "a".repeat(64),
                match: createMatcher([narrow]),
            };
            const scoped = {
                sourceAccountId: "source-a",
                accountId: "account",
                ids: ["small", "large"],
            };
            const result = await applyMerchantRules(
                sql as Transaction,
                100,
                scoped,
                catalogue,
            );
            assert.equal(result.processed, 2);
            assert.equal(result.matched, 1);
            const rows =
                await sql`select user_redbark_id,remote_id as id,merchant_id,merchant_rule_id,merchant_rule_version from stash.redbark_transaction order by user_redbark_id,id`;
            const small = rows.find(
                (r) => r.id === "small" && r.user_redbark_id === ownerA,
            );
            assert.ok(small);
            assert.notEqual(small.merchant_id, original.merchant_id);
            assert.equal(small.merchant_rule_id, narrow.id);
            assert.equal(
                rows.find((r) => r.id === "large")?.merchant_id,
                original.merchant_id,
            );
            assert.equal(
                rows.find((r) => r.user_redbark_id === ownerB)
                    ?.merchant_rule_version,
                null,
            );
            assert.equal(
                await merchantRulesReady(
                    sql as Transaction,
                    original.merchant_id,
                    catalogue.version,
                ),
                false,
            );
            const [logo] =
                await sql`select sha512,expires_at::text as expiry from stash.merchant_logo where merchant_id=${small.merchant_id}`;
            assert.equal(
                logo.sha512,
                createHash("sha512")
                    .update(Buffer.from(icons[narrow.id].base64, "base64"))
                    .digest("hex"),
            );
            assert.equal(logo.expiry, "infinity");
            const [curated] =
                await sql`select identity from stash.merchant where id=${small.merchant_id}`;
            assert.equal(curated.identity.source, "txn_merchant");
            assert.equal(curated.identity.catalogue_version, catalogue.version);
            const [job] =
                await sql`select state,stage from stash.merchant_enrichment_job where merchant_id=${small.merchant_id}`;
            assert.equal(job.state, "idle");
            assert.equal(job.stage, "logo");
            assert.equal(
                (
                    await applyMerchantRules(
                        sql as Transaction,
                        100,
                        scoped,
                        catalogue,
                    )
                ).processed,
                0,
            );
            await applyMerchantRules(
                sql as Transaction,
                100,
                undefined,
                catalogue,
            );
            assert.equal(
                await merchantRulesReady(
                    sql as Transaction,
                    original.merchant_id,
                    catalogue.version,
                ),
                true,
            );

            // Removed rules restore the normal merchant from the original descriptor.
            const removed = {
                ...catalogue,
                version: "b".repeat(64),
                match: createMatcher([]),
            };
            await applyMerchantRules(
                sql as Transaction,
                100,
                undefined,
                removed,
            );
            const [restored] =
                await sql`select merchant_id,merchant_rule_id from stash.redbark_transaction where user_redbark_id=${ownerA} and remote_id='small'`;
            assert.equal(restored.merchant_id, original.merchant_id);
            assert.equal(restored.merchant_rule_id, null);
            assert.equal(
                await merchantRulesReady(
                    sql as Transaction,
                    small.merchant_id,
                    removed.version,
                ),
                false,
            );

            // No bundled icon permits a logo job, but never identity research.
            await applyMerchantRules(sql as Transaction, 100, undefined, {
                ...catalogue,
                version: "c".repeat(64),
                icons: {},
            });
            assert.equal(
                (
                    await sql`select stage from stash.merchant_enrichment_job where merchant_id=${small.merchant_id}`
                )[0].stage,
                "logo",
            );
            assert.equal(
                (
                    await sql`select merchant_id from stash.merchant_logo where merchant_id=${small.merchant_id}`
                ).length,
                0,
            );

            // Payload changes immediately invalidate rule provenance.
            await sql`update stash.redbark_transaction set payload=jsonb_set(payload,'{description}','"OTHER"'::jsonb) where user_redbark_id=${ownerA} and remote_id='small'`;
            assert.equal(
                (
                    await sql`select merchant_rule_version from stash.redbark_transaction where user_redbark_id=${ownerA} and remote_id='small'`
                )[0].merchant_rule_version,
                null,
            );
            await applyMerchantRules(sql as Transaction, 100);
            assert.equal(
                (
                    await sql`select merchant_rule_version from stash.redbark_transaction where user_redbark_id=${ownerA} and remote_id='small'`
                )[0].merchant_rule_version,
                catalogueVersion,
            );

            // Previous stamps for identical rules must stay eligible without reprocessing.
            const [, legacyVersion] = acceptedCatalogueVersions();
            assert.ok(legacyVersion);
            assert.notEqual(legacyVersion, catalogueVersion);
            await sql`update stash.redbark_transaction set merchant_rule_version=${legacyVersion}
                where user_redbark_id=${ownerA} and remote_id='small'`;
            const upgraded = await applyMerchantRules(sql as Transaction, 100);
            assert.equal(upgraded.processed, 0);
            assert.equal(upgraded.remaining, false);
            assert.equal(
                await merchantRulesReady(
                    sql as Transaction,
                    original.merchant_id,
                ),
                true,
            );

            // A catalogue merchant cannot be overwritten by a provider identity.
            const owner = "a3557f60-d851-4928-94b8-50f206dbaac3";
            const payable = await claimMerchant(
                sql as Transaction,
                owner,
                claim,
            );
            assert.ok(payable);
            assert.equal(payable.id, original.merchant_id);
            assert.equal(payable.descriptor, "OTHER");
            assert.equal(
                await merchantInTransaction(
                    sql as Transaction,
                    owner,
                    merchantCommandSchema.parse({
                        action: "reserve",
                        id: original.merchant_id,
                        provider: "openai",
                    }),
                ),
                true,
            );
            await sql`update stash.redbark_transaction set merchant_rule_version=null where user_redbark_id=${ownerA} and remote_id='small'`;
            await assert.rejects(
                merchantInTransaction(
                    sql as Transaction,
                    owner,
                    merchantCommandSchema.parse({
                        action: "reserve",
                        id: original.merchant_id,
                        provider: "openai",
                    }),
                ),
                /merchant_rules_pending/,
            );
            assert.equal(
                (
                    await sql`select used from stash.merchant_provider_usage where provider='openai'`
                )[0].used,
                1,
            );
            await sql`update stash.merchant_enrichment_job set state='processing',stage='identify',owner=${owner},lease_until=now()+interval '1 minute' where merchant_id=${small.merchant_id}`;
            await assert.rejects(
                merchantInTransaction(
                    sql as Transaction,
                    owner,
                    merchantCommandSchema.parse({
                        action: "identified",
                        id: small.merchant_id,
                        identity: {
                            entity: null,
                            brand: "Wrong",
                            domain: null,
                            location: null,
                            abn: null,
                            phone: null,
                            confidence: 0.9,
                            source: "openai",
                            model: "test",
                            evidence: [],
                        },
                    }),
                ),
                /catalogue_identity_is_authoritative/,
            );
            await sql`update stash.merchant_enrichment_job set stage='logo' where merchant_id=${small.merchant_id}`;
            const bundledIcon = icons[narrow.id];
            await assert.rejects(
                merchantInTransaction(
                    sql as Transaction,
                    owner,
                    merchantCommandSchema.parse({
                        action: "logo",
                        id: small.merchant_id,
                        base64: bundledIcon.base64,
                        content_type: bundledIcon.content_type,
                        sha512: createHash("sha512")
                            .update(Buffer.from(bundledIcon.base64, "base64"))
                            .digest("hex"),
                        domain: "apple.com",
                    }),
                ),
                /catalogue_icon_is_authoritative/,
            );
            // The real page writer projects and matches new data in the same transaction.
            await commitPage(
                sql as Transaction,
                {
                    id: owner,
                    source_account_id: "source-a",
                    started_at: new Date().toISOString(),
                },
                {
                    id: owner,
                    kind: "transaction",
                    scope_id: "account",
                    spec: {},
                    attempts: 0,
                    revision: 0,
                },
                {
                    action: "commit",
                    account: "source-a",
                    task_id: owner,
                    revision: 0,
                    records: [
                        {
                            id: "page-transaction",
                            payload: {
                                account: "account",
                                description: "PAYPAL *MIATRIX MIATRI",
                                amount: { amount: -2999, currency: "AUD" },
                            },
                        },
                    ],
                    children: [],
                    state: {},
                    complete: true,
                },
            );
            const [ingested] =
                await sql`select merchant_rule_id,merchant_rule_version from stash.redbark_transaction where user_redbark_id=${ownerA} and remote_id='page-transaction'`;
            assert.equal(ingested.merchant_rule_id, "paypal-miatrix");
            assert.equal(ingested.merchant_rule_version, catalogueVersion);
            assert.equal(
                (
                    await sql`select id from stash.redbark_transaction where user_redbark_id=${ownerB} and remote_id='page-transaction'`
                ).length,
                0,
            );
            console.log(
                "Per-transaction matching, exact amounts, owner scope, icons, rematching and provider precedence passed.",
            );
            // Roll back every fixture and queue change.
            throw "rollback-fixtures";
        });
    } catch (error) {
        if (error !== "rollback-fixtures") throw error;
    } finally {
        await db.end();
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
