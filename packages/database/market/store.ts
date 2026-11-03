import "server-only";

import {
    FX_CURRENCIES,
    type MarketObservation,
} from "@repo/shared/market/types";
import { DomainError } from "../query";
import { inTransaction, type Transaction } from "../transaction";
import {
    applyMetalValuations,
    instanceCurrency,
    lockMetalValuations,
} from "../wealth/metals/repository";
import { wealthToday } from "../wealth/reporting-date";
import { applyCryptoPrices } from "./holdings";

interface Settings {
    metals: boolean;
    crypto: boolean;
    signal: AbortSignal;
    now?: Date;
}
const positiveDecimal = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;

/** Preserve provider precision while rejecting non-positive or unbounded decimal input. */
const decimal = (value: string): string => {
    if (
        value.length > 100 ||
        !positiveDecimal.test(value) ||
        !/[1-9]/.test(value)
    )
        throw new DomainError("Invalid market price");

    return value;
};

/** Reject impossible observations without treating an old valid quote as fresh. */
const observed = (value: string, now: Date): string => {
    const time = Date.parse(value);
    if (
        !Number.isFinite(time) ||
        time > now.getTime() + 300000 ||
        time < Date.UTC(2000, 0, 1)
    )
        throw new DomainError("Invalid market observation date");

    return new Date(time).toISOString();
};

/** Convert cached USD ounces using dated FX, retaining the quote's actual reporting day. */
const metalPrices = async (sql: Transaction): Promise<void> => {
    const currency = await instanceCurrency(sql);
    for (const metal of ["XAU", "XAG", "XPT"] as const) {
        const [quote] = await sql<
            {
                price: string;
                observed_at: string;
                rate: string | null;
                fx_date: string | null;
            }[]
        >`
            select q.price,q.observed_at,case when ${currency}='USD' then 1::numeric else fx.rate end as rate,fx.date as fx_date
            from stash.market_quote q left join lateral (
                select rate,date from stash.market_fx where currency=${currency}
                    and date<=(q.observed_at at time zone 'UTC')::date
                    and date>=(q.observed_at at time zone 'UTC')::date-7 order by date desc limit 1
            ) fx on true where q.kind='metal' and q.symbol=${metal}`;
        if (!quote?.rate) continue;

        // Refetching a stale quote must not create today's valuation or replace a later manual entry.
        const date = wealthToday(new Date(quote.observed_at));
        const [request] = await sql<
            { id: string }[]
        >`insert into stash.precious_metal_request(provider,price_date,metal,currency,status,completed_at)
            values('stash_pro',${date},${metal},${currency},'complete',now())
            on conflict(provider,price_date,metal,currency) do update set completed_at=now() returning id`;
        await sql`insert into stash.precious_metal_price(request_id,provider,metal,currency,price_date,observed_at,price_per_gram,price_per_troy_ounce,price_per_unit,melt_price_per_gram,currency_info,raw_response)
            values(${request.id},'stash_pro',${metal},${currency},${date},${quote.observed_at},
                (${quote.price}::numeric*${quote.rate}::numeric)/31.103476800000000000000000000000::numeric,
                ${quote.price}::numeric*${quote.rate}::numeric,'{}','{}','{}',
                ${sql.json({ source: "stash_pro", currency: "USD", unit: "troy_ounce", price: quote.price, fxRate: quote.rate, fxDate: quote.fx_date })})
            on conflict(provider,metal,currency,price_date) do update set observed_at=excluded.observed_at,
                price_per_gram=excluded.price_per_gram,price_per_troy_ounce=excluded.price_per_troy_ounce,
                raw_response=excluded.raw_response,fetched_at=now()
            where stash.precious_metal_price.observed_at<=excluded.observed_at`;
        await applyMetalValuations(sql, metal, currency, date);
    }
};

/** Commit a validated observation and derived prices together; errors never erase the last good cache. */
export const saveMarketObservation = async (
    input: MarketObservation,
    settings: Settings,
): Promise<void> => {
    const now = settings.now ?? new Date();
    settings.signal.throwIfAborted();
    await inTransaction(async (sql) => {
        await lockMetalValuations(sql);
        await sql`select pg_advisory_xact_lock(hashtextextended('market:observations',0))`;
        settings.signal.throwIfAborted();
        if (input.kind === "fx") {
            if (input.base !== "USD" || input.rows.length > 366)
                throw new DomainError("Invalid currency observations");
            for (const row of input.rows) {
                if (
                    !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
                    row.date > now.toISOString().slice(0, 10)
                )
                    throw new DomainError("Invalid currency date");
                const asOf = observed(row.asOf, now);
                for (const currency of FX_CURRENCIES) {
                    const rate = row.rates[currency];
                    if (rate === null) continue;
                    await sql`insert into stash.market_fx(currency,date,rate,observed_at)
                        values(${currency},${row.date},${decimal(rate)},${asOf})
                        on conflict(currency,date) do update set rate=excluded.rate,observed_at=excluded.observed_at,fetched_at=now()
                        where stash.market_fx.observed_at<=excluded.observed_at`;
                }
            }
        } else {
            if (
                input.currency !== "USD" ||
                input.unit !== (input.kind === "crypto" ? "coin" : "troy_ounce")
            )
                throw new DomainError("Invalid price units");
            await sql`insert into stash.market_quote(kind,symbol,price,observed_at)
                values(${input.kind},${input.symbol},${decimal(input.price)},${observed(input.asOf, now)})
                on conflict(kind,symbol) do update set price=excluded.price,observed_at=excluded.observed_at,fetched_at=now()
                where stash.market_quote.observed_at<=excluded.observed_at`;
        }
        settings.signal.throwIfAborted();
        if (settings.metals) await metalPrices(sql);
        if (settings.crypto) await applyCryptoPrices(sql);
        settings.signal.throwIfAborted();
    });
};
