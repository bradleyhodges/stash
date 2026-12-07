import "server-only";

import { ulidSchema } from "@repo/shared/records/identifiers";
import { z } from "zod/v4";
import { DomainError } from "../query";
import {
    inTransaction,
    lockOwner,
    requireRow,
    type Transaction,
} from "../transaction";

const MAX_STRIPE_AUTHORIZE_ATTEMPTS = 5;

const connectionSchema = z.strictObject({
    accountId: z.string().regex(/^acct_[A-Za-z0-9]+$/),
    name: z.string().min(1).max(160),
    livemode: z.boolean(),
    encryptedKey: z
        .string()
        .regex(/^v[12]\./)
        .max(8192),
});

/** Consume one Stripe connection attempt under the owner's rate limit. */
export const authorizeStripeAttempt = (user: string): Promise<void> => {
    return inTransaction(async (sql) => {
        await lockConnectionOwner(sql, user);
        const [{ count }] = await sql<
            { count: number }[]
        >`select count(*)::int as count from stash.stripe_attempt where "user"=${user} and kind='authorize' and created_at>now()-interval '1 minute'`;
        if (count >= MAX_STRIPE_AUTHORIZE_ATTEMPTS)
            throw new DomainError(
                "Too many connection attempts. Wait a minute and try again",
                429,
            );
        await sql`delete from stash.stripe_attempt where "user"=${user} and created_at<now()-interval '1 day'`;
        await sql`insert into stash.stripe_attempt("user",kind) values(${user},'authorize')`;
    });
};

/** Save the encrypted key and activate the verified Stripe account within the transaction. */
export const connectStripeInTransaction = async (
    sql: Transaction,
    user: string,
    input: z.input<typeof connectionSchema>,
): Promise<string> => {
    const c = connectionSchema.parse(input);
    await lockConnectionOwner(sql, user);

    // Replace the saved key and invalidate leases on connections it no longer serves
    await sql`insert into stash.user_preferences("user",is_stripe_integration_enabled,stripe_api_key) values(${user},true,${c.encryptedKey}) on conflict("user") do update set is_stripe_integration_enabled=true,stripe_api_key=excluded.stripe_api_key,modified_at=now()`;
    await sql`update stash.stripe_connection set disabled_at=now(),lease_token=null,lease_until=null where "user"=${user} and (remote_id<>${c.accountId} or livemode<>${c.livemode})`;

    return requireRow(
        await sql<
            { id: string }[]
        >`insert into stash.stripe_connection("user",remote_id,name,livemode) values(${user},${c.accountId},${c.name},${c.livemode}) on conflict("user",remote_id,livemode) do update set name=excluded.name,disabled_at=null,last_error_code=null,failure_count=0,next_sync_at=now(),lease_token=null,lease_until=null returning id`,
    ).id;
};

/** Connect the verified Stripe account in a database transaction. */
export const connectStripe = (
    user: string,
    input: z.input<typeof connectionSchema>,
): Promise<string> => {
    return inTransaction((sql) => connectStripeInTransaction(sql, user, input));
};

/** Queue a sync for an active owned connection, coalescing recent requests. */
export const requestStripeSync = (
    user: string,
    connection: string,
): Promise<void> => {
    ulidSchema.parse(connection);

    return inTransaction(async (sql) => {
        await lockConnectionOwner(sql, user);
        requireRow(
            await sql`select id from stash.stripe_connection where "user"=${user} and id=${connection} and disabled_at is null`,
            "Stripe connection is unavailable",
        );
        // A recent request already scheduled a near-term sync for this owner
        if (
            (
                await sql`select id from stash.stripe_attempt where "user"=${user} and kind='sync' and created_at>now()-interval '1 minute' limit 1`
            ).length
        )
            return;
        requireRow(
            await sql`update stash.stripe_connection set next_sync_at=least(next_sync_at,now()+interval '5 seconds') where "user"=${user} and id=${connection} and disabled_at is null and exists(select 1 from stash.user_preferences where "user"=${user} and is_stripe_integration_enabled and stripe_api_key like any (array['v1.%','v2.%'])) returning id`,
            "Stripe connection is unavailable",
        );
        await sql`insert into stash.stripe_attempt("user",kind) values(${user},'sync')`;
    });
};

/** Disconnect an owned Stripe account, clear its key, and invalidate outstanding leases. */
export const disconnectStripe = (
    user: string,
    connection: string,
): Promise<void> => {
    ulidSchema.parse(connection);

    return inTransaction(async (sql) => {
        await lockConnectionOwner(sql, user);
        requireRow(
            await sql`select id from stash.stripe_connection where "user"=${user} and id=${connection}`,
            "Stripe connection is unavailable",
        );
        await sql`update stash.user_preferences set is_stripe_integration_enabled=false,stripe_api_key=null,modified_at=now() where "user"=${user}`;
        await sql`update stash.stripe_connection set disabled_at=coalesce(disabled_at,now()),lease_token=null,lease_until=null where "user"=${user}`;
    });
};

/** Take the same owner and income advisory locks used by income commands. */
const lockConnectionOwner = async (
    sql: Transaction,
    user: string,
): Promise<void> => {
    await lockOwner(sql, user);
    await sql`select pg_advisory_xact_lock(hashtextextended(${`income:${user}`},0))`;
};
