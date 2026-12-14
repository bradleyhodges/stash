import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { merchantCommandSchema } from "@repo/shared/merchants/schemas";
import { catalogueVersion } from "@repo/txn-merchant";
import { merchantInTransaction, nextMerchantRetry } from "../merchants/write";
import { commandSchema, redbarkInTransaction } from "../redbark/commands";
import {
    inTransaction,
    requireRow,
    type Transaction,
    transactionClient,
} from "../transaction";

/**
 * Verify that skipped optional reads do not hide a complete bank transaction scan.
 *
 * @param sql - The rolled-back fixture transaction.
 * @param owner - The current import lease owner.
 * @param account - The fixture's provider profile ID.
 * @param link - The local association whose freshness is checked.
 */
const verifyRedbarkFreshness = async (
    sql: Transaction,
    owner: string,
    account: string,
    link: string,
): Promise<void> => {
    const coveredThrough = "2026-10-09T07:00:00Z";

    // Complete both cycles with the limited scopes of a regular Stash credential.
    for (const status of ["completed", "failed"] as const) {
        const startedAt =
            status === "completed" ? coveredThrough : "2026-10-09T08:00:00Z";
        const cycle = requireRow(
            await sql<{ id: string }[]>`
                insert into stash.redbark_consumer_cycle (source_account_id, scheduled_hour, started_at)
                values (${account}, ${startedAt}, ${startedAt}) returning id`,
        );
        await sql`
            insert into stash.redbark_consumer_task (cycle_id, job_key, kind, spec, status)
            values (${cycle.id}, 'inventory', 'account_item', '{}', 'completed'),
                (${cycle.id}, 'transactions', 'transaction', '{}', ${status}),
                (${cycle.id}, 'other-transactions', 'transaction', '{}', 'completed'),
                (${cycle.id}, 'keys', 'api_key', '{}', 'skipped'),
                (${cycle.id}, 'events', 'event_destination', '{}', 'skipped')`;

        // Keep the partial result visible while recording only verified transaction coverage.
        const outcome = await redbarkInTransaction(sql, owner, {
            action: "finish",
            account,
        });
        assert.equal(outcome.status, "partial");
        assert.equal(
            requireRow(
                await sql<{ covered: boolean }[]>`
                    select last_synced_at is not distinct from ${coveredThrough}::timestamptz as covered
                    from stash.user_redbark where id=${link}`,
            ).covered,
            true,
            `Expected coverage through the last complete transaction scan (${status} scan)`,
        );
    }
};

/** All fixtures, lease changes and quota reservations are rolled back; no providers are contacted. */
async function main() {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");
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
                const credential = createHash("sha512")
                    .update(owner)
                    .digest("hex");
                const legacyCredential = createHash("sha256")
                    .update(owner)
                    .digest("hex");
                await sql`insert into stash."user"(id,email,username) values(${user},${`${user}@example.invalid`},${user})`;
                const { id: link } = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into stash.user_redbark("user",remote_id) values(${user},${account}) returning id`,
                );
                // The lease edit is invisible outside this short rolled-back transaction.
                await sql`insert into stash.redbark_consumer_lease(id,owner,expires_at) values(true,${owner},now()+interval '5 minutes') on conflict(id) do update set owner=excluded.owner,expires_at=excluded.expires_at`;
                const rb = (
                    action: string,
                    data: Record<string, unknown> = {},
                ) =>
                    redbarkInTransaction(
                        sql,
                        owner,
                        commandSchema.parse({ credential, ...data, action }),
                    );
                assert.deepEqual(await rb("renew"), { owned: true });
                // Simulate a restarted importer with old and new gates for the same provider key.
                await sql`insert into stash.redbark_request_gate
                    (credential_id, operation, scope_id, retry_at, snapshot_pending, error_code, request_id)
                    values (${legacyCredential}, 'get_me', '', now()+interval '120 seconds', true, 'rate_limit_exceeded', 'legacy-profile'),
                        (${legacyCredential}, 'list_institutions', '', now()+interval '180 seconds', false, 'rate_limit_exceeded', 'legacy-read'),
                        (${legacyCredential}, 'list_connections', 'scoped', now()+interval '60 seconds', false, 'rate_limit_exceeded', 'legacy-scoped')`;
                await rb("cooldown", {
                    operations: ["get_me"],
                    scope: "",
                    delay_seconds: 60,
                    code: "rate_limit_exceeded",
                    request_id: "fixture-profile",
                });
                await rb("cooldown", {
                    operations: ["list_connections"],
                    scope: "scoped",
                    delay_seconds: 120,
                    code: "rate_limit_exceeded",
                    request_id: "fixture-scoped",
                });
                const profile = {
                    enqueue: false,
                    legacy_credential: legacyCredential,
                };
                await assert.rejects(
                    () =>
                        redbarkInTransaction(
                            sql,
                            other,
                            commandSchema.parse({
                                action: "profile",
                                credential,
                                ...profile,
                            }),
                        ),
                    /lease_or_revision_lost/,
                );
                for (const replay of [profile, profile])
                    assert.deepEqual(await rb("profile", replay), {
                        deferred: true,
                        enqueue: true,
                    });
                assert.deepEqual(
                    (
                        await sql<
                            { request_id: string }[]
                        >`select request_id from stash.redbark_request_gate
                        where credential_id=${credential} order by operation`
                    ).map((row) => row.request_id),
                    ["legacy-profile", "fixture-scoped", "legacy-read"],
                );
                assert.equal(
                    (
                        await sql`select 1 from stash.redbark_request_gate where credential_id=${legacyCredential}`
                    ).length,
                    0,
                );
                await sql`update stash.redbark_request_gate set retry_at=now()
                    where credential_id=${credential} and operation='get_me'`;
                assert.deepEqual(await rb("profile", { enqueue: false }), {
                    deferred: false,
                    enqueue: true,
                });
                const enqueued = await rb("enqueue", {
                    profile: { id: account, object: "account", plan: "test" },
                    jobs: [
                        {
                            key: "fixture",
                            operation: "list_institutions",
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
                    >`select id from stash.redbark_consumer_task where cycle_id=${String(enqueued.cycle_id)}`,
                );
                assert.equal(
                    (await rb("profile", { enqueue: false })).enqueue,
                    false,
                );
                assert.deepEqual(await rb("next", { account }), {
                    waiting: true,
                });
                await rb("cooldown", {
                    operations: ["list_institutions", "list_connections"],
                    scope: "",
                    delay_seconds: 120,
                    code: "rate_limit_exceeded",
                    request_id: "fixture-read",
                });
                // The next invocation sees the same gate, while a replacement key has its own allowance.
                await rb("release");
                assert.equal((await rb("acquire")).acquired, true);
                assert.deepEqual(await rb("next", { account }), {
                    waiting: true,
                });
                assert.ok(
                    (await rb("next", { account, credential: "b".repeat(128) }))
                        .task,
                );
                await sql`update stash.redbark_request_gate set retry_at=now() where credential_id=${credential}`;
                assert.ok((await rb("next", { account })).task);
                const cycle = String(enqueued.cycle_id);
                const previous = {
                    operation: "list_connections",
                    input: { query: { limit: 100, "include[]": ["accounts"] } },
                    kind: "connection",
                    scope: "",
                    reconcile: true,
                    priority: 20,
                };
                const legacyKey = createHash("sha256")
                    .update(
                        JSON.stringify([
                            previous.operation,
                            previous.input,
                            previous.kind,
                            previous.scope,
                        ]),
                    )
                    .digest("hex");
                const checkpoint = {
                    page: "opaque-page-2",
                    visited: ["opaque-page-1"],
                };
                const legacyTask = requireRow(
                    await sql<{ id: string }[]>`
                        insert into stash.redbark_consumer_task
                            (cycle_id, job_key, kind, scope_id, spec, state, reconcile, priority, revision, pages)
                        values (${cycle}, ${legacyKey}, ${previous.kind}, ${previous.scope},
                            ${sql.json({ ...previous, key: legacyKey })}, ${sql.json(checkpoint)},
                            ${previous.reconcile}, ${previous.priority}, 3, 3)
                        returning id`,
                );
                // Discovery can produce the previous input in a different object key order.
                const pending = [100, 50].map((limit) => {
                    const input = {
                        query: { "include[]": ["accounts"], limit },
                    };
                    const key = createHash("sha512")
                        .update(
                            JSON.stringify([
                                previous.operation,
                                input,
                                previous.kind,
                                previous.scope,
                            ]),
                        )
                        .digest("hex");

                    return { ...previous, input, key, priority: 30 };
                });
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
                    children: [...pending, pending[1]],
                    state: { cursor: "next" },
                    complete: true,
                };
                await rb("commit", page);
                assert.equal(
                    requireRow(
                        await sql<
                            { name: string }[]
                        >`select name from stash.redbark_institution where user_redbark_id=${link}`,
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
                const remaining = await sql<
                    {
                        id: string;
                        job_key: string;
                        state: unknown;
                        revision: number;
                        pages: number;
                    }[]
                >`select id, job_key, state, revision, pages from stash.redbark_consumer_task
                    where cycle_id=${cycle} and status='pending' order by priority`;
                assert.deepEqual(
                    remaining.map(({ job_key }) => job_key),
                    [legacyKey, pending[1].key],
                );
                assert.deepEqual(remaining[0], {
                    id: legacyTask.id,
                    job_key: legacyKey,
                    state: checkpoint,
                    revision: 3,
                    pages: 3,
                });
                for (const next of remaining) {
                    const { task: visible } = await rb("next", { account });
                    assert.ok(
                        visible &&
                            typeof visible === "object" &&
                            "id" in visible,
                    );
                    assert.equal(visible.id, next.id);
                    await rb("commit", {
                        account,
                        task_id: next.id,
                        revision: next.revision,
                        records: [],
                        children: [],
                        state: {},
                        complete: true,
                    });
                }
                assert.equal(
                    (await rb("finish", { account })).status,
                    "succeeded",
                );
                await verifyRedbarkFreshness(sql, owner, account, link);
                const { id: mid } = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into stash.merchant(lookup_key,descriptor,country_code) values(${randomUUID()},'Fixture','AU') returning id`,
                );
                const { id: localAccount } = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into stash.redbark_account(remote_id,"user",user_redbark_id) values(${account},${user},${link}) returning id`,
                );
                await sql`insert into stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at) values(${link},${localAccount},'quota-fixture','{}',now(),now())`;
                await sql`update stash.redbark_transaction set merchant_id=${mid},merchant_rule_version=${catalogueVersion} where user_redbark_id=${link} and account_id=${localAccount} and remote_id='quota-fixture'`;
                await sql`insert into stash.merchant_enrichment_job(merchant_id,state,owner,lease_until) values(${mid},'processing',${owner},now()+interval '4 minutes')`;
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
                        >`select research_attempt from stash.merchant_enrichment_job where merchant_id=${mid}`,
                    ).research_attempt,
                    1,
                );
                await sql`update stash.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes' where merchant_id=${mid}`;
                await assert.rejects(
                    () => merchant("research"),
                    /invalid_research_pass/,
                );
                await merchant("fallback");
                await sql`update stash.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes' where merchant_id=${mid}`;
                await sql`insert into stash.merchant_provider_usage(provider,period,used) values('brandfetch_transaction',date_trunc('month',now() at time zone 'UTC')::date,99) on conflict(provider,period) do update set used=99`;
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
                await sql`update stash.merchant_enrichment_job set state='processing',owner=${owner},lease_until=now()+interval '4 minutes' where merchant_id=${mid}`;
                const image = Buffer.from("RIFF0000WEBPfixture"),
                    hash = createHash("sha512").update(image).digest("hex");
                await assert.rejects(
                    () =>
                        merchant("logo", {
                            base64: image.toString("base64"),
                            content_type: "image/webp",
                            domain: "example.invalid",
                            sha512: "a".repeat(128),
                        }),
                    /invalid_logo/,
                );
                await merchant("logo", {
                    base64: image.toString("base64"),
                    content_type: "image/webp",
                    domain: "example.invalid",
                    sha512: hash,
                });
                assert.equal(
                    requireRow(
                        await sql<
                            { sha512: string }[]
                        >`select sha512 from stash.merchant_logo where merchant_id=${mid}`,
                    ).sha512,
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
