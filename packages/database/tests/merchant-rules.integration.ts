import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { catalogueVersion, createMatcher, rules } from "@repo/txn-merchant";
import { icons } from "@repo/txn-merchant/icons";
import postgres from "postgres";
import { claimMerchant } from "../merchants/claim";
import {
    applyMerchantRules,
    bundledCatalogue,
    merchantRulesReady,
} from "../merchants/rules";
import { merchantCommandSchema } from "../merchants/schemas";
import { merchantInTransaction } from "../merchants/write";
import { commitPage } from "../redbark/pages";
import type { Transaction } from "../transaction";

// Only use a disposable local database; this test creates its fixture schema.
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
    const migration = (name: string) =>
        readFile(
            new URL(`../../setup/supabase/migrations/${name}`, import.meta.url),
            "utf8",
        );
    try {
        await db.begin(async (sql) => {
            await sql.unsafe(`
            create role anon; create role authenticated; create role service_role;
            create table public.user_redbark(id text primary key, account_id text, "user" text);
            create table public.redbark_transaction(
                user_redbark_id text not null references public.user_redbark,
                account_id text not null, id text not null, payload jsonb not null,
                description text generated always as (payload->>'description') stored,
                merchant_name text generated always as (payload->>'merchant_name') stored,
                merchant_category_code text, reference text, extended_description text,
                category_id text, source_category_id text generated always as (payload->>'category') stored,
                amount numeric generated always as ((payload#>>'{amount,amount}')::numeric) stored,
                currency text generated always as (payload#>>'{amount,currency}') stored,
                date text, status text, observed_at timestamptz default now(), changed_at timestamptz default now(), deleted_at timestamptz,
                primary key(user_redbark_id,account_id,id)
            );
            create table public.redbark_category(user_redbark_id text,id text);
            create table public.redbark_resource(source_account_id text,kind text,scope_id text,resource_id text,payload jsonb,seen_cycle uuid,observed_at timestamptz default now(),changed_at timestamptz default now(),deleted_at timestamptz,primary key(source_account_id,kind,scope_id,resource_id));
            create table public.redbark_consumer_task(id text primary key,state jsonb,revision integer default 0,pages integer default 0,rows_seen integer default 0,attempts integer,error_code text,request_id text,updated_at timestamptz,status text);
        `);
            await sql.unsafe(
                await migration("20261008090127_merchant_enrichment.sql"),
            );
            await sql.unsafe(
                `alter table public.merchant_enrichment_job add column research_attempt integer not null default 0, add column last_attempted_at timestamptz, add column last_completed_at timestamptz`,
            );
            await sql.unsafe(
                await migration(
                    "20261010044150_transaction_merchant_rules.sql",
                ),
            );
            await sql`insert into public.user_redbark values('owner-a','source-a','user-a'),('owner-b','source-b','user-b')`;
            const projection = (
                await migration(
                    "20261008075243_redbark_relationship_indexes.sql",
                )
            ).match(
                /CREATE OR REPLACE FUNCTION public\.redbark_project_resource[\s\S]*?\$\$;/,
            )?.[0];
            assert.ok(projection);
            await sql.unsafe(projection);
            await sql.unsafe(
                `create function public.test_project() returns trigger language plpgsql as $$ begin perform public.redbark_project_resource(NEW); return NEW; end $$; create trigger test_project after insert or update on public.redbark_resource for each row execute function public.test_project()`,
            );
            const insert = async (
                id: string,
                amount: number,
                owner = "owner-a",
                description = "PAYPAL *APPLE.COM/BILL",
            ) => {
                await sql`insert into public.redbark_transaction(user_redbark_id,account_id,id,payload) values(${owner},'account',${id},${sql.json({ description, merchant_name: "PAYPAL", amount: { amount, currency: "AUD" } })})`;
            };
            await insert("small", -1999);
            await insert("large", -20000);
            await insert("small", -1999, "owner-b");
            const [original] = await sql<
                { merchant_id: string }[]
            >`select merchant_id from public.redbark_transaction where id='small' and user_redbark_id='owner-a'`;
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
            const narrow = {
                ...rules[0],
                match: {
                    ...rules[0].match,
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
                await sql`select user_redbark_id,id,merchant_id,merchant_rule_id,merchant_rule_version from public.redbark_transaction order by user_redbark_id,id`;
            const small = rows.find(
                (r) => r.id === "small" && r.user_redbark_id === "owner-a",
            );
            assert.ok(small);
            assert.notEqual(small.merchant_id, original.merchant_id);
            assert.equal(small.merchant_rule_id, narrow.id);
            assert.equal(
                rows.find((r) => r.id === "large")?.merchant_id,
                original.merchant_id,
            );
            assert.equal(
                rows.find((r) => r.user_redbark_id === "owner-b")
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
                await sql`select sha256,expires_at::text as expiry from public.merchant_logo where merchant_id=${small.merchant_id}`;
            assert.equal(logo.sha256, icons[narrow.id].sha256);
            assert.equal(logo.expiry, "infinity");
            const [curated] =
                await sql`select identity from public.merchant where id=${small.merchant_id}`;
            assert.equal(curated.identity.source, "txn_merchant");
            assert.equal(curated.identity.catalogue_version, catalogue.version);
            const [job] =
                await sql`select state,stage from public.merchant_enrichment_job where merchant_id=${small.merchant_id}`;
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
                await sql`select merchant_id,merchant_rule_id from public.redbark_transaction where user_redbark_id='owner-a' and id='small'`;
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
                    await sql`select stage from public.merchant_enrichment_job where merchant_id=${small.merchant_id}`
                )[0].stage,
                "logo",
            );
            assert.equal(
                (
                    await sql`select merchant_id from public.merchant_logo where merchant_id=${small.merchant_id}`
                ).length,
                0,
            );

            // Payload changes immediately invalidate rule provenance.
            await sql`update public.redbark_transaction set payload=jsonb_set(payload,'{description}','"OTHER"'::jsonb) where user_redbark_id='owner-a' and id='small'`;
            assert.equal(
                (
                    await sql`select merchant_rule_version from public.redbark_transaction where user_redbark_id='owner-a' and id='small'`
                )[0].merchant_rule_version,
                null,
            );
            await applyMerchantRules(sql as Transaction, 100);
            assert.equal(
                (
                    await sql`select merchant_rule_version from public.redbark_transaction where user_redbark_id='owner-a' and id='small'`
                )[0].merchant_rule_version,
                catalogueVersion,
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
            await sql`update public.redbark_transaction set merchant_rule_version=null where user_redbark_id='owner-a' and id='small'`;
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
                    await sql`select used from public.merchant_provider_usage where provider='openai'`
                )[0].used,
                1,
            );
            await sql`update public.merchant_enrichment_job set state='processing',stage='identify',owner=${owner},lease_until=now()+interval '1 minute' where merchant_id=${small.merchant_id}`;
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
            await sql`update public.merchant_enrichment_job set stage='logo' where merchant_id=${small.merchant_id}`;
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
                        sha256: bundledIcon.sha256,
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
                    id: "page-fixture",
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
                await sql`select merchant_rule_id,merchant_rule_version from public.redbark_transaction where user_redbark_id='owner-a' and id='page-transaction'`;
            assert.equal(ingested.merchant_rule_id, "paypal-miatrix");
            assert.equal(ingested.merchant_rule_version, catalogueVersion);
            assert.equal(
                (
                    await sql`select id from public.redbark_transaction where user_redbark_id='owner-b' and id='page-transaction'`
                ).length,
                0,
            );
            console.log(
                "Per-transaction matching, exact amounts, owner scope, icons, rematching and provider precedence passed.",
            );
            // Roll back fixture tables and roles as well as data.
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
