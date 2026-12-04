import "server-only";

import { z } from "zod/v4";

import { queryDtoPage, sql } from "../drizzle/query";
import { DomainError, queryData } from "../query";
import { createDatabaseClient } from "../server";
import { inTransaction, requireRow, type Transaction } from "../transaction";
import type { StripeCacheRow } from "./client";
import type { StripeClaim, StripeSyncStore } from "./sync";

const identifier = z.string().min(1).max(255);
const cacheRow = z
    .strictObject({
        id: identifier,
        date: z.iso.datetime({ offset: true }),
        amount: z.number().int().safe(),
        fee: z.number().int().safe(),
        net: z.number().int().safe(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        status: z.enum(["pending", "available"]),
        type: z.string().min(1).max(100),
        reporting_category: z.string().max(100),
        source_id: identifier.nullable(),
        related_source_id: identifier.nullable().default(null),
        customer_id: identifier.nullable(),
        description: z.string().max(4000),
        metadata: z
            .record(z.string().max(40), z.string().max(500))
            .refine((value) => Object.keys(value).length <= 50),
    })
    .refine((r) => BigInt(r.amount) - BigInt(r.fee) === BigInt(r.net));
/** The cache and cursor move together; a stale worker cannot write after disconnect or lease replacement. */
export async function cacheStripeRows(
    sql: Transaction,
    connection: string,
    lease: string,
    input: StripeCacheRow[],
    pendingOnly = false,
) {
    const rows = z
        .array(cacheRow)
        .max(pendingOnly ? 1 : 200)
        .parse(input);
    if (
        Buffer.byteLength(JSON.stringify(rows)) > 4194304 ||
        new Set(rows.map((r) => r.id)).size !== rows.length
    )
        throw new DomainError("Stripe cache batch is invalid");
    const owner = requireRow(
        await sql<
            { user: string }[]
        >`select c."user" from stash.stripe_connection c join stash.user_preferences p on p."user"=c."user" where c.id=${connection} and c.lease_token=${lease} and c.lease_until>clock_timestamp() and c.disabled_at is null and p.is_stripe_integration_enabled and p.stripe_api_key like any (array['v1.%','v2.%']) for update of c`,
        "Stripe sync lease is unavailable",
    ).user;
    if (pendingOnly && rows.length)
        requireRow(
            await sql`select id from stash.stripe_transaction where connection_id=${connection} and "user"=${owner} and remote_id=${rows[0].id}`,
            "Stripe pending receipt is unavailable",
        );
    if (rows.length) {
        const values = rows.map(({ id, ...r }) => ({
            ...r,
            remote_id: id,
            metadata: r.metadata,
            connection_id: connection,
            user: owner,
        }));
        await sql`insert into stash.stripe_transaction ${sql(values)} on conflict(connection_id,remote_id) do update set date=excluded.date,amount=excluded.amount,fee=excluded.fee,net=excluded.net,currency=excluded.currency,status=excluded.status,type=excluded.type,reporting_category=excluded.reporting_category,source_id=excluded.source_id,related_source_id=excluded.related_source_id,customer_id=excluded.customer_id,description=excluded.description,metadata=excluded.metadata,observed_at=now() where not ${pendingOnly} or stripe_transaction.status='pending' or (stripe_transaction.related_source_id is null and excluded.related_source_id is not null and excluded.status='available')`;
    }
}
/** Advance a leased connection's cursor and cache its rows in the same transaction. */
export const checkpointStripe = async (
    sql: Transaction,
    connection: string,
    lease: string,
    rows: StripeCacheRow[],
    cursor: string | null,
    complete: boolean,
): Promise<void> => {
    if (complete ? cursor !== null : !cursor || cursor.length > 128)
        throw new DomainError("Stripe cache batch is invalid");
    await cacheStripeRows(sql, connection, lease, rows);

    // A lost lease invalidates the entire batch, including the rows just cached.
    requireRow(
        await sql`update stash.stripe_connection c set sync_cursor=${complete ? null : cursor},
            sync_from=case when ${complete} then greatest(0,sync_until-604800) else sync_from end,
            sync_until=case when ${complete} then null else sync_until end,
            next_sync_at=case when ${complete} then clock_timestamp()+interval '1 hour' else clock_timestamp() end,
            lease_until=clock_timestamp()+interval '2 minutes',
            last_success_at=case when ${complete} then clock_timestamp() else last_success_at end,
            last_error_code=null,failure_count=0
            where c.id=${connection} and c.lease_token=${lease} and c.lease_until>clock_timestamp()
            and c.disabled_at is null and exists (
                select 1 from stash.user_preferences p where p."user"=c."user"
                and p.is_stripe_integration_enabled and p.stripe_api_key like any (array['v1.%','v2.%'])
            ) returning c.id`,
        "Stripe sync lease is unavailable",
    );
};
const safeErrors = new Set([
    "stripe_credentials",
    "stripe_permissions",
    "stripe_rate_limited",
    "stripe_unavailable",
    "stripe_invalid_response",
    "stripe_timeout",
    "stripe_sync_failed",
]);
/** Provider workers use short fenced transactions and cached service queries, never application RPCs. */
export async function createStripeSyncStore(
    signal: AbortSignal,
): Promise<StripeSyncStore> {
    const db = await createDatabaseClient();
    let claims: StripeClaim[] = [];

    return {
        async claim() {
            signal.throwIfAborted();
            claims = await inTransaction(async (sql) => {
                const rows = await sql<
                    (Omit<StripeClaim, "sync_from" | "sync_until"> & {
                        sync_from: string;
                        sync_until: string;
                    })[]
                >`with due as (select c.id from stash.stripe_connection c join stash.user_preferences p on p."user"=c."user" where c.disabled_at is null and p.is_stripe_integration_enabled and p.stripe_api_key like any (array['v1.%','v2.%']) and c.next_sync_at<=now() and (c.lease_until is null or c.lease_until<=now()) order by c.next_sync_at,c.id for update of c skip locked limit 1),claimed as (update stash.stripe_connection c set lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',sync_until=coalesce(sync_until,floor(extract(epoch from now()))::bigint) from due where c.id=due.id returning c.*) select c.id,c."user",c.lease_token,c.sync_from,c.sync_until,c.sync_cursor,p.stripe_api_key as encrypted_key from claimed c join stash.user_preferences p on p."user"=c."user"`;

                return rows.map((r) => ({
                    ...r,
                    sync_from: Number(r.sync_from),
                    sync_until: Number(r.sync_until),
                }));
            });

            return claims;
        },
        async pending(connection) {
            const owner = claims.find((c) => c.id === connection)?.user;
            if (!owner)
                throw new DomainError("Stripe sync lease is unavailable");

            return (
                queryData(
                    await queryDtoPage<{ remote_id: string }>(
                        db,
                        sql`select remote_id from stash.stripe_transaction where connection_id=${connection} and "user"=${owner} and (status='pending' or (related_source_id is null and (source_id like 're_%' or source_id like 'dp_%'))) order by observed_at`,
                        { limit: 1, signal },
                    ),
                ) ?? []
            ).map((r) => r.remote_id);
        },
        async checkpoint(connection, lease, rows, cursor, complete) {
            signal.throwIfAborted();
            await inTransaction((sql) =>
                checkpointStripe(
                    sql,
                    connection,
                    lease,
                    rows,
                    cursor,
                    complete,
                ),
            );
        },
        async refresh(connection, lease, rows) {
            signal.throwIfAborted();
            await inTransaction((sql) =>
                cacheStripeRows(sql, connection, lease, rows, true),
            );
        },
        async release(connection, lease) {
            await inTransaction(async (sql) => {
                await sql`update stash.stripe_connection set lease_token=null,lease_until=null where id=${connection} and lease_token=${lease} and lease_until>now()`;
            });
        },
        async fail(connection, lease, code) {
            await inTransaction(async (sql) => {
                requireRow(
                    await sql`update stash.stripe_connection set last_error_code=${safeErrors.has(code) ? code : "stripe_sync_failed"},failure_count=least(failure_count+1,1000000),next_sync_at=now()+make_interval(secs=>least(3600,60*power(2,least(failure_count,6)))::integer),lease_token=null,lease_until=null where id=${connection} and lease_token=${lease} and lease_until>now() and disabled_at is null returning id`,
                    "Stripe sync lease is unavailable",
                );
            });
        },
    };
}
