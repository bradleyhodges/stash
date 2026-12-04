import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import type { StripeCacheRow } from "../stripe/client";
import { connectStripeInTransaction } from "../stripe/connections";
import { cacheStripeRows, checkpointStripe } from "../stripe/store";
import { inTransaction, transactionClient } from "../transaction";

/** Exercises cache fencing and atomic checkpoints without contacting Stripe or persisting fixtures. */
async function main() {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient(),
        rollback = Symbol("rollback Stripe fixtures");
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const user = `test-stripe-${randomUUID()}`;
                await sql`insert into stash."user"(id,email,username) values(${user},${`${user}@example.invalid`},${user})`;
                const connection = await connectStripeInTransaction(sql, user, {
                    accountId: "acct_fixture",
                    name: "Fixture",
                    livemode: false,
                    encryptedKey: "v2.fixture",
                });
                const lease = randomUUID();
                await sql`update stash.stripe_connection set lease_token=${lease},lease_until=now()+interval '2 minutes',sync_until=1791500000 where id=${connection}`;
                const row: StripeCacheRow = {
                    id: "txn_fixture",
                    date: "2026-10-01T00:00:00Z",
                    amount: 50000,
                    fee: 500,
                    net: 49500,
                    currency: "AUD",
                    status: "pending",
                    type: "charge",
                    reporting_category: "charge",
                    description: "Fixture rental",
                    source_id: "ch_fixture",
                    customer_id: "cus_fixture",
                    metadata: { property: "Fixture" },
                };
                await checkpointStripe(
                    sql,
                    connection,
                    lease,
                    [row],
                    "txn_fixture",
                    false,
                );
                const [first] = await sql<
                    { count: number; cursor: string }[]
                >`select (select count(*)::int from stash.stripe_transaction where connection_id=${connection}) as count,sync_cursor as cursor from stash.stripe_connection where id=${connection}`;
                assert.deepEqual(first, { count: 1, cursor: "txn_fixture" });
                const [identity] = await sql<
                    { id: string }[]
                >`select id from stash.stripe_transaction where connection_id=${connection} and remote_id=${row.id}`;
                assert.match(connection, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
                assert.match(identity.id, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
                await assert.rejects(
                    () => cacheStripeRows(sql, connection, randomUUID(), [row]),
                    /lease is unavailable/,
                );
                await assert.rejects(
                    () =>
                        cacheStripeRows(sql, connection, lease, [
                            { ...row, net: 0 },
                        ]),
                    /./,
                );
                await cacheStripeRows(
                    sql,
                    connection,
                    lease,
                    [{ ...row, status: "available" }],
                    true,
                );
                await cacheStripeRows(
                    sql,
                    connection,
                    lease,
                    [{ ...row, description: "Must not replace available" }],
                    true,
                );
                const [saved] = await sql<
                    {
                        id: string;
                        description: string;
                        status: string;
                        metadata: Record<string, string>;
                    }[]
                >`select id,description,status,metadata from stash.stripe_transaction where connection_id=${connection} and remote_id=${row.id}`;
                assert.deepEqual(saved, {
                    id: identity.id,
                    description: "Fixture rental",
                    status: "available",
                    metadata: { property: "Fixture" },
                });
                await cacheStripeRows(
                    sql,
                    connection,
                    lease,
                    [
                        {
                            ...row,
                            status: "available",
                            related_source_id: "ch_original",
                        },
                    ],
                    true,
                );
                const [enriched] =
                    await sql`select status,related_source_id from stash.stripe_transaction where connection_id=${connection} and remote_id=${row.id}`;
                assert.deepEqual(enriched, {
                    status: "available",
                    related_source_id: "ch_original",
                });
                await assert.rejects(
                    () =>
                        sql.savepoint(async (tx) => {
                            await checkpointStripe(
                                tx,
                                connection,
                                lease,
                                [{ ...row, id: "txn_rollback" }],
                                null,
                                true,
                            );
                            throw new Error("forced rollback");
                        }),
                    /forced rollback/,
                );
                const [rolledBack] = await sql<
                    { count: number; cursor: string }[]
                >`select (select count(*)::int from stash.stripe_transaction where connection_id=${connection}) as count,sync_cursor as cursor from stash.stripe_connection where id=${connection}`;
                assert.deepEqual(
                    rolledBack,
                    first,
                    "Cache rows and cursor must roll back together",
                );
                await checkpointStripe(sql, connection, lease, [], null, true);
                const [complete] = await sql<
                    {
                        cursor: string | null;
                        until: string | null;
                        from: string;
                    }[]
                >`select sync_cursor as cursor,sync_until as until,sync_from as "from" from stash.stripe_connection where id=${connection}`;
                assert.deepEqual(complete, {
                    cursor: null,
                    until: null,
                    from: String(1791500000 - 604800),
                });
                await sql`update stash.stripe_connection set disabled_at=now() where id=${connection}`;
                await assert.rejects(
                    () => cacheStripeRows(sql, connection, lease, [row]),
                    /lease is unavailable/,
                );
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        const [{ count }] = await db<
            { count: number }[]
        >`select count(*)::int as count from stash."user" where id like 'test-stripe-%'`;
        assert.equal(count, 0);
        console.log(
            "Verified Stripe lease fencing, exact amounts, metadata, pending transitions, atomic cursor updates and disconnect rejection; fixtures rolled back.",
        );
    } finally {
        await db.end({ timeout: 1 });
    }
}
main().catch((error) => {
    console.error(
        error instanceof assert.AssertionError
            ? error.message
            : {
                  name: error?.name,
                  code: error?.code ?? "unknown",
                  message: error?.message ?? "Verification failed",
              },
    );
    process.exitCode = 1;
});
