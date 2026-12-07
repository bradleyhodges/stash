import "server-only";

import type {
    MetalQuoteInput,
    MetalSymbol,
} from "@repo/shared/wealth/metals/types";
import { instanceConfigFields } from "../../instance-config/schema";
import { DomainError } from "../../query";
import { requireRow, type Transaction } from "../../transaction";
import { wealthToday } from "../reporting-date";

const MAX_MONTHLY_GOLDAPI_REQUESTS = 100;

type MetalRequest = { id: string; currency: string; price_date: string };

/** Lock before asset rows so holdings created during a sync cannot miss its new quote. */
export const lockMetalValuations = async (sql: Transaction): Promise<void> => {
    await sql`select pg_advisory_xact_lock(hashtextextended('goldapi:asset-valuations',0))`;
};

/** Provider requests use the instance currency; saved holdings retain their own currency. */
export const instanceCurrency = async (sql: Transaction): Promise<string> => {
    if (process.env.STASH_CURRENCY !== undefined)
        return instanceConfigFields.shape.currency.parse(
            process.env.STASH_CURRENCY,
        );

    return requireRow(
        await sql<
            { currency: string }[]
        >`select currency from stash.instance_config where singleton`,
    ).currency;
};

/** Reserve before making a network request: uncertain outcomes must still consume quota. */
export const claimMetalRequest = async (
    sql: Transaction,
    metal: MetalSymbol,
    now: Date = new Date(),
): Promise<MetalRequest | null> => {
    await sql`select pg_advisory_xact_lock(hashtextextended('goldapi:quota',0))`;
    const date = wealthToday(now);
    const currency = await instanceCurrency(sql);
    const month = `${now.toISOString().slice(0, 7)}-01`;

    // The provider's quota month uses UTC while holding prices use the Perth calendar day
    const [{ count }] = await sql<
        { count: number }[]
    >`select count(*)::int as count from stash.precious_metal_request
        where provider='goldapi' and started_at>=${month}::date::timestamp at time zone 'UTC'
        and started_at<(${month}::date+interval '1 month')::timestamp at time zone 'UTC'`;
    if (count >= MAX_MONTHLY_GOLDAPI_REQUESTS) return null;

    const [request] = await sql<
        MetalRequest[]
    >`insert into stash.precious_metal_request(price_date,metal,currency,started_at)
        values(${date},${metal},${currency},${now.toISOString()}) on conflict do nothing returning id,currency,price_date`;

    return request ?? null;
};

/** A quote and the resulting holding values commit together; old quantities stay in history. */
export const recordMetalPrice = async (
    sql: Transaction,
    requestId: string,
    quote: MetalQuoteInput,
): Promise<string> => {
    // Coordinate with holdings edits before checking the reserved request
    await lockMetalValuations(sql);
    const request = requireRow(
        await sql<
            {
                metal: string;
                currency: string;
                price_date: string;
                status: string;
            }[]
        >`select metal,currency,price_date,status from stash.precious_metal_request where id=${requestId} for update`,
    );
    if (
        request.status !== "pending" ||
        request.metal !== quote.metal ||
        request.currency !== quote.currency
    )
        throw new DomainError("Price does not match the reserved request");

    const json = (value: unknown) =>
        sql.json(JSON.parse(JSON.stringify(value)));
    const [row] = await sql<
        { id: string }[]
    >`insert into stash.precious_metal_price ${sql({
        request_id: requestId,
        metal: quote.metal,
        currency: quote.currency,
        price_date: request.price_date,
        observed_at: quote.observedAt,
        market_open_at: quote.marketOpenAt,
        exchange: quote.exchange,
        provider_symbol: quote.symbol,
        price_per_gram: quote.pricePerGram,
        price_per_troy_ounce: quote.pricePerTroyOunce,
        open_price: quote.openPrice,
        previous_close_price: quote.previousClosePrice,
        low_price: quote.lowPrice,
        high_price: quote.highPrice,
        change: quote.change,
        change_percent: quote.changePercent,
        ask: quote.ask,
        bid: quote.bid,
        spread: json(quote.spread),
        day_range: json(quote.range),
        price_per_unit: json(quote.pricePerUnit),
        melt_price_per_gram: json(quote.meltPricePerGram),
        currency_info: json(quote.currencyInfo),
        raw_response: json(quote.raw),
    })} returning id`;

    await applyMetalValuations(
        sql,
        quote.metal,
        quote.currency,
        request.price_date,
    );
    await sql`update stash.precious_metal_request set status='complete',completed_at=now() where id=${requestId}`;

    return row.id;
};

/** Shared decimal valuation path for both providers; observation time prevents stale rewinds. */
export const applyMetalValuations = async (
    sql: Transaction,
    metal: string,
    currency: string,
    priceDate: string,
): Promise<void> => {
    const [latest] = await sql<
        { id: string }[]
    >`select id from stash.precious_metal_price where metal=${metal} and currency=${currency} order by observed_at desc,price_date desc,fetched_at desc limit 1`;
    if (!latest) return;

    // Round the final holding value in PostgreSQL to preserve per-gram quote precision
    // Retain GoldAPI's requested-day snapshot without moving a newer selected quote backwards
    await sql`with valued as (
        update stash.other_asset a set current_value=round(a.quantity_grams*p.price_per_gram,2),
            valuation_date=(p.observed_at at time zone 'Australia/Perth')::date,metal_price_id=p.id
        from stash.precious_metal_price p
        where p.id=${latest.id} and a.deleted_at is null and a.currency=p.currency
            and a.asset_type=case p.metal when 'XAU' then 'gold' when 'XAG' then 'silver' else 'platinum' end
            and (a.valuation_date is null or a.valuation_date<=(p.observed_at at time zone 'Australia/Perth')::date)
            and not exists(select 1 from stash.asset_valuation later where later.asset_id=a.id and later.kind='other'
                and later.date>(p.observed_at at time zone 'Australia/Perth')::date)
        returning a.id,a."user",a.current_value,a.quantity_grams,a.metal_price_id,a.valuation_date
    ) insert into stash.asset_valuation("user",asset_id,kind,value,date,metal_price_id,quantity_grams)
        select "user",id,'other',current_value,greatest(${priceDate}::date,valuation_date),metal_price_id,quantity_grams from valued
        on conflict(asset_id,date) where metal_price_id is not null do update
        set value=excluded.value,metal_price_id=excluded.metal_price_id,quantity_grams=excluded.quantity_grams`;
};
