import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { catalogueVersion } from "@repo/txn-merchant";
import { merchantCommandSchema } from "../merchants/schemas";
import { merchantInTransaction, nextMerchantRetry } from "../merchants/write";
import { commandSchema, redbarkInTransaction } from "../redbark/commands";
import { inTransaction, requireRow, transactionClient } from "../transaction";

/** All fixtures, lease changes and quota reservations are rolled back; no providers are contacted. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const rollback = Symbol("rollback queues"),
        db = transactionClient();
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const owner = randomUUID(),
                    other = randomUUID(),
                    user = `test-queue-${randomUUID()}`,
                    account = `account-${randomUUID()}`;
                await sql`insert into public."User"(id,email,username) values(${user},${`${user}@example.invalid`},${user})`;
                const { id: link } = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into public.user_redbark("user",remote_id) values(${user},${account}) returning id`,
                );
                // The lease edit is invisible outside this short rolled-back transaction.
                await sql`insert into public.redbark_consumer_lease(id,owner,expires_at) values(true,${owner},now()+interval '5 minutes') on conflict(id) do update set owner=excluded.owner,expires_at=excluded.expires_at`;
                const rb = (
                    action: string,
                    data: Record<string, unknown> = {},
                ) =>
                    redbarkInTransaction(
                        sql,
                        owner,
                        commandSchema.parse({ ...data, action }),
                    );
                const enqueued = await rb("enqueue", {
                    profile: { id: account, object: "account", plan: "test" },
                    jobs: [
                        {
                            key: "fixture",
                            operation: "institutions",
                            input: {},
                            kind: "institution",
                            scope: "",
                            reconcile: true,
                            priority: 10,
                        },
                    ],
                });
                const task = requireRow(
                    await sql<
                        { id: string }[]
                    >`select id from public.redbark_consumer_task where cycle_id=${String(enqueued.cycle_id)}`,
                );
                const page = {
                    account,
                    task_id: task.id,
                    revision: 0,
                    records: [
                        {
                            id: "fixture",
                            payload: {
                                id: "fixture",
                                provider: "test",
                                name: "Fixture Bank",
                                logo: "https://example.invalid/logo.png",
                            },
                        },
                    ],
                    children: [],
                    state: { cursor: "next" },
                    complete: true,
                };
                await rb("commit", page);
                assert.equal(
                    requireRow(
                        await sql<
                            { name: string }[]
                        >`select name from public.redbark_institution where user_redbark_id=${link}`,
                    ).name,
                    "Fixture Bank",
                );
                await assert.rejects(
                    () => rb("commit", page),
                    /lease_or_revision_lost/,
                );
                await assert.rejects(
                    () =>
                        redbarkInTransaction(sql, other, { action: "release" }),
                    /lease_or_revision_lost/,
                );
                assert.equal(
                    (await rb("finish", { account })).status,
                    "succeeded",
                );
                const { id: mid } = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into public.merchant(lookup_key,descriptor,country_code) values(${randomUUID()},'Fixture','AU') returning id`,
                );
                const { id: localAccount } = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into public.redbark_account(remote_id,"user",user_redbark_id) values(${account},${user},${link}) returning id`,
                );
                await sql`insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at) values(${link},${localAccount},'quota-fixture','{}',now(),now())`;
                await sql`update public.redbark_transaction set merchant_id=${mid},merchant_rule_version=${catalogueVersion} where user_redbark_id=${link} and account_id=${localAccount} and remote_id='quota-fixture'`;
                await sql`insert into public.merchant_enrichment_job(merchant_id,state,owner,lease_until) values(${mid},'processing',${owner},now()+interval '4 minutes')`;
                const merchant = (
                    action: string,
                    data: Record<string, unknown> = {},
                ) =>
                    merchantInTransaction(
                        sql,
                        owner,
                        merchantCommandSchema.parse({
                            id: mid,
                            ...data,
                            action,
                        }),
                    );
                await assert.rejects(
                    () =>
                        merchantInTransaction(
                            sql,
                            other,
                            merchantCommandSchema.parse({
                                action: "negative",
                                id: mid,
                            }),
                        ),
                    /lease_lost/,
                );
                await merchant("research");
                assert.equal(
                    requireRow(
                        await sql<
                            { research_attempt: number }[]
                        >`select research_attempt from public.merchant_enrichment_job where merchant_id=${mid}`,
                    ).research_attempt,
                    1,
                );
                await sql`update public.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes' where merchant_id=${mid}`;
                await assert.rejects(
                    () => merchant("research"),
                    /invalid_research_pass/,
                );
                await merchant("fallback");
                await sql`update public.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes' where merchant_id=${mid}`;
                await sql`insert into public.merchant_provider_usage(provider,period,used) values('brandfetch_transaction',date_trunc('month',now() at time zone 'UTC')::date,99) on conflict(provider,period) do update set used=99`;
                assert.equal(
                    await merchant("reserve", {
                        provider: "brandfetch_transaction",
                    }),
                    true,
                );
                assert.equal(
                    await merchant("reserve", {
                        provider: "brandfetch_transaction",
                    }),
                    false,
                );
                const identity = {
                    entity: "Fixture",
                    brand: "Fixture",
                    domain: "example.invalid",
                    location: null,
                    abn: null,
                    phone: null,
                    confidence: 1,
                    source: "openai",
                    model: "fixture",
                    evidence: [],
                };
                await merchant("identified", { identity });
                await sql`update public.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes' where merchant_id=${mid}`;
                const image = Buffer.from("RIFF0000WEBPfixture"),
                    hash = createHash("sha256").update(image).digest("hex");
                await assert.rejects(
                    () =>
                        merchant("logo", {
                            base64: image.toString("base64"),
                            content_type: "image/webp",
                            domain: "example.invalid",
                            sha256: "a".repeat(64),
                        }),
                    /invalid_logo/,
                );
                await merchant("logo", {
                    base64: image.toString("base64"),
                    content_type: "image/webp",
                    domain: "example.invalid",
                    sha256: hash,
                });
                assert.equal(
                    requireRow(
                        await sql<
                            { sha256: string }[]
                        >`select sha256 from public.merchant_logo where merchant_id=${mid}`,
                    ).sha256,
                    hash,
                );
                assert.equal(
                    nextMerchantRetry(new Date("2024-01-31T23:00:00Z"), 0),
                    "2024-02-01T00:00:00.000Z",
                );
                assert.ok(
                    nextMerchantRetry(new Date("2024-01-31T23:00:00Z"), 1) <
                        "2024-03-01",
                );
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        console.log(
            "Queue lease fencing, cached projection, revisions, quota caps and image integrity passed; all fixtures rolled back.",
        );
    } finally {
        await db.end();
    }
}
main().catch((error) => {
    console.error(
        error instanceof Error ? error.message : "Queue verification failed",
    );
    process.exitCode = 1;
});
