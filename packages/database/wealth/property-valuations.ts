import "server-only";

import { randomUUID } from "node:crypto";
import {
    type PropertyValueResponse,
    propertyValueResponseSchema,
} from "@repo/shared/wealth/property-valuations";
import { DomainError } from "../query";
import { inTransaction, lockOwner, type Transaction } from "../transaction";

const MAX_CLAIM_BATCH = 100;
const MIN_LEASE_MS = 1000;
const MAX_LEASE_MS = 3600000;
const MAX_QUOTE_CLOCK_SKEW_MS = 60000;
const MISSING_FX_RETRY_MS = 6 * 3600000;
const MIN_RETRY_MS = 60000;
const MAX_RETRY_MS = 7 * 86400000;

export interface PropertyValuationClaim {
    id: string;
    userId: string;
    addressId: string;
    currency: string;
    token: string;
    revision: number;
    previousRateLimitMs: number;
}

interface ClaimOptions {
    limit: number;
    now: Date;
    leaseMs: number;
    signal?: AbortSignal;
}

interface CompletionOptions {
    now: Date;
    signal?: AbortSignal;
}

interface ClaimedProperty {
    valuation_date: string | null;
    valuation_manual_date: string | null;
    valuation_estimate: PropertyValueResponse | null;
}

type CompletionResult =
    | "updated"
    | "unchanged"
    | "superseded"
    | "fx_unavailable";

/** Add a calendar month in UTC, preserving the check time and clamping the day at month end. */
export const nextPropertyValuationCheck = (now: Date): Date => {
    const result = new Date(now);
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + 1);
    const lastDay = new Date(
        Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
    ).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));

    return result;
};

/** Require a valid clock so valuation leases can expire. */
const checkClock = (now: Date, signal?: AbortSignal): void => {
    signal?.throwIfAborted();
    if (!Number.isFinite(now.getTime()))
        throw new DomainError("Invalid property valuation clock");
};

/** Persist a bounded retry without losing either the last estimate or the current financial value. */
const releaseClaim = async (
    sql: Transaction,
    claim: PropertyValuationClaim,
    options: CompletionOptions,
    errorCode: string | null,
    nextCheck: Date,
    quote?: PropertyValueResponse,
): Promise<void> => {
    options.signal?.throwIfAborted();
    await sql`update stash.property set valuation_lease_token=null,valuation_lease_expires_at=null,
        valuation_last_checked_at=${options.now.toISOString()},valuation_next_check_at=${nextCheck.toISOString()},
        valuation_last_error_code=${errorCode},
        valuation_estimate=case when ${quote !== undefined} then ${sql.json(quote ?? null)} else valuation_estimate end
        where id=${claim.id} and "user"=${claim.userId} and valuation_lease_token=${claim.token}::uuid and valuation_revision=${claim.revision}`;
};

/** Acquire an owner lock before the row lock, matching normal wealth writes and manual valuations. */
const eligibleClaim = async (
    sql: Transaction,
    claim: PropertyValuationClaim,
    options: CompletionOptions,
): Promise<ClaimedProperty | undefined> => {
    const [owner] =
        await sql`select id from stash."user" where id=${claim.userId}`;
    if (!owner) return undefined;
    await lockOwner(sql, claim.userId);
    options.signal?.throwIfAborted();
    const [row] = await sql<
        ClaimedProperty[]
    >`select valuation_date,valuation_manual_date,valuation_estimate from stash.property
        where id=${claim.id} and "user"=${claim.userId} and deleted_at is null
        and automatic_valuation and country_code='AU' and au_realestate_property_id=${claim.addressId}
        and currency=${claim.currency} and valuation_revision=${claim.revision}
        and valuation_lease_token=${claim.token}::uuid and valuation_lease_expires_at>${options.now.toISOString()} for update`;

    return row;
};

/** Claim bounded due work atomically; row locks are released before any hosted request begins. */
export const claimPropertyValuations = async (
    options: ClaimOptions,
): Promise<PropertyValuationClaim[]> => {
    checkClock(options.now, options.signal);
    if (
        !Number.isInteger(options.limit) ||
        options.limit < 1 ||
        options.limit > MAX_CLAIM_BATCH
    )
        throw new DomainError(
            "Property valuation batch must contain 1 to 100 properties",
        );
    if (
        !Number.isInteger(options.leaseMs) ||
        options.leaseMs < MIN_LEASE_MS ||
        options.leaseMs > MAX_LEASE_MS
    )
        throw new DomainError(
            "Property valuation lease must last 1 second to 1 hour",
        );
    const expires = new Date(options.now.getTime() + options.leaseMs);

    return inTransaction(async (sql) => {
        // All linked properties share one hosted service. A saved 429 also gates the next scheduler run.
        const due = await sql<{ id: string }[]>`select id from stash.property
            where deleted_at is null and automatic_valuation and country_code='AU'
                and nullif(btrim(au_realestate_property_id),'') is not null
                and (valuation_next_check_at is null or valuation_next_check_at<=${options.now.toISOString()})
                and (valuation_lease_expires_at is null or valuation_lease_expires_at<=${options.now.toISOString()})
                and not exists (select 1 from stash.property_valuation_cooldown
                    where retry_at>${options.now.toISOString()})
            order by valuation_next_check_at nulls first,id limit ${options.limit} for update skip locked`;
        const claims: PropertyValuationClaim[] = [];
        for (const row of due) {
            options.signal?.throwIfAborted();
            const [claim] = await sql<
                PropertyValuationClaim[]
            >`update stash.property
                set valuation_lease_token=${randomUUID()}::uuid,valuation_lease_expires_at=${expires.toISOString()}
                where id=${row.id}
                returning id,"user" as "userId",au_realestate_property_id as "addressId",currency,
                    valuation_lease_token as token,valuation_revision as revision,
                    case when valuation_last_error_code in ('rate_limited','provider_rate_limited')
                        then coalesce(extract(epoch from (valuation_next_check_at-valuation_last_checked_at))*1000,0)
                        else 0 end::double precision as "previousRateLimitMs"`;
            claims.push(claim);
        }

        return claims;
    });
};

/** Apply a validated midpoint, its audit evidence and history in one owner-serialized transaction. */
export const completePropertyValuation = async (
    claim: PropertyValuationClaim,
    input: PropertyValueResponse,
    options: CompletionOptions,
): Promise<CompletionResult> => {
    checkClock(options.now, options.signal);
    const quote = propertyValueResponseSchema.parse(input);
    if (quote.addressId !== claim.addressId)
        throw new DomainError(
            "Property estimate does not match the claimed address",
        );
    if (
        Date.parse(quote.checkedAt) >
        options.now.getTime() + MAX_QUOTE_CLOCK_SKEW_MS
    )
        throw new DomainError("Property check timestamp is in the future");

    return inTransaction(async (sql) => {
        const row = await eligibleClaim(sql, claim, options);
        if (!row) return "superseded";
        const next = nextPropertyValuationCheck(options.now);
        const [alreadyApplied] =
            await sql`select id from stash.property_valuation_observation
            where property_id=${claim.id} and address_id=${claim.addressId} and source_date=${quote.lastUpdated}`;

        // Never replace a newer manual value or regress the provider's observation date.
        if (
            alreadyApplied ||
            (row.valuation_manual_date &&
                quote.lastUpdated <= row.valuation_manual_date) ||
            (row.valuation_date && quote.lastUpdated < row.valuation_date) ||
            (row.valuation_estimate &&
                quote.lastUpdated < row.valuation_estimate.lastUpdated)
        ) {
            await releaseClaim(sql, claim, options, null, next);
            return "unchanged";
        }

        // Both USD-base legs must come from the same trusted observation day within seven days of the estimate.
        const [conversion] = await sql<
            {
                value: string;
                aud_rate: string | null;
                target_rate: string | null;
                fx_date: string | null;
            }[]
        >`
            select round(${quote.midRangeValue}::numeric * (case when ${claim.currency}='AUD' then 1::numeric else fx.target_rate/fx.aud_rate end),2)::text as value,
                fx.aud_rate::text,fx.target_rate::text,fx.fx_date
            from (select 1) singleton left join lateral (
                select aud.rate as aud_rate,case when ${claim.currency}='USD' then 1::numeric else target.rate end as target_rate,aud.date as fx_date
                from stash.market_fx aud left join stash.market_fx target on target.currency=${claim.currency} and target.date=aud.date
                where aud.currency='AUD' and aud.date<=${quote.lastUpdated}::date and aud.date>=${quote.lastUpdated}::date-7
                    and (${claim.currency}='USD' or target.rate is not null)
                order by aud.date desc limit 1
            ) fx on ${claim.currency}<>'AUD'`;
        if (!conversion.value) {
            await releaseClaim(
                sql,
                claim,
                options,
                "fx_unavailable",
                new Date(options.now.getTime() + MISSING_FX_RETRY_MS),
                quote,
            );
            return "fx_unavailable";
        }
        if (
            Number(conversion.value) <= 0 ||
            Number(conversion.value) > 1000000000000
        )
            throw new DomainError(
                "Converted property estimate exceeds the supported value range",
            );
        options.signal?.throwIfAborted();
        const [history] = await sql<
            { id: string }[]
        >`insert into stash.asset_valuation ("user",asset_id,kind,value,date)
            values (${claim.userId},${claim.id},'property',${conversion.value},${quote.lastUpdated}) returning id`;
        await sql`insert into stash.property_valuation_observation
            (property_id,address_id,source_date,quote,checked_at,currency,value,aud_rate,target_rate,fx_date,asset_valuation_id)
            values (${claim.id},${claim.addressId},${quote.lastUpdated},${sql.json(quote)},${options.now.toISOString()},${claim.currency},${conversion.value},${conversion.aud_rate},${conversion.target_rate},${conversion.fx_date},${history.id})`;
        await sql`update stash.property set wealth_current_value=${conversion.value},valuation_date=${quote.lastUpdated}
            where id=${claim.id} and "user"=${claim.userId}`;
        await releaseClaim(sql, claim, options, null, next, quote);

        return "updated";
    });
};

/** Record a provider-wide limit independently of whether this property's lease is still eligible. */
export const failPropertyValuation = async (
    claim: PropertyValuationClaim,
    errorCode: string,
    options: CompletionOptions & { retryAfterMs: number },
): Promise<{ retryAt: Date | null; propertyRetryScheduled: boolean }> => {
    checkClock(options.now, options.signal);
    if (!/^[a-z][a-z0-9_]{0,63}$/.test(errorCode))
        throw new DomainError("Invalid property valuation error code");
    if (!Number.isFinite(options.retryAfterMs))
        throw new DomainError("Invalid property valuation retry delay");

    const delay = Math.max(
        MIN_RETRY_MS,
        Math.min(MAX_RETRY_MS, options.retryAfterMs),
    );

    return inTransaction(async (sql) => {
        let retryAt = new Date(options.now.getTime() + delay);
        const rateLimited =
            errorCode === "rate_limited" ||
            errorCode === "provider_rate_limited";

        // Relinking or archiving this property cannot lift a limit that also applies to other owners.
        if (rateLimited) {
            const [gate] = await sql<
                { retry_at: string }[]
            >`insert into stash.property_valuation_cooldown (retry_at)
                values (${retryAt.toISOString()}) on conflict (singleton) do update
                set retry_at=greatest(stash.property_valuation_cooldown.retry_at, excluded.retry_at)
                returning retry_at`;
            retryAt = new Date(gate.retry_at);
        }

        // A superseded claim may update the shared deadline only. Leave the edited property's status alone.
        if (!(await eligibleClaim(sql, claim, options)))
            return {
                retryAt: rateLimited ? retryAt : null,
                propertyRetryScheduled: false,
            };

        await releaseClaim(sql, claim, options, errorCode, retryAt);

        return { retryAt, propertyRetryScheduled: true };
    });
};
