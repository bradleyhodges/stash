import "server-only";

import { DomainError } from "../query";
import { requireRow, type Transaction } from "../transaction";

/** Update only explicitly opted-in holdings; an unavailable FX pair leaves their previous value intact. */
export async function applyCryptoPrices(
    sql: Transaction,
    owner: string | null = null,
    holding: string | null = null,
) {
    await sql`with candidates as (
        select h.id,q.observed_at,q.price,
            case when h.currency='USD' then 1::numeric else fx.rate end as rate,
            case when h.currency='USD' then null else fx.date end as fx_date
        from stash.holding h join stash.market_quote q on q.kind='crypto' and q.symbol=h.symbol
        left join lateral (
            select rate,date from stash.market_fx where currency=h.currency
                and date<=(q.observed_at at time zone 'UTC')::date
                and date>=(q.observed_at at time zone 'UTC')::date-7
            order by date desc limit 1
        ) fx on true
        where h.price_source='stash_pro' and h.type='crypto'
            and (${owner}::text is null or h."user"=${owner}) and (${holding}::text is null or h.id=${holding})
            and (h.price_observed_at is null or h.price_observed_at<=q.observed_at)
            and (h.price_date is null or h.price_date<=(q.observed_at at time zone 'Australia/Perth')::date)
    ) update stash.holding h set current_price=round(c.price*c.rate,8),
        price_date=(c.observed_at at time zone 'Australia/Perth')::date,
        price_observed_at=c.observed_at,price_fx_date=c.fx_date
    from candidates c where h.id=c.id and h.price_source='stash_pro' and c.rate is not null
        and c.price*c.rate<1000000000000`;
}

/** Source selection is owner-scoped and never changes another owner's manual prices. */
export async function selectHoldingPriceSource(
    sql: Transaction,
    owner: string,
    id: string,
    source: "manual" | "stash_pro",
) {
    const row = requireRow(
        await sql<
            { symbol: string; type: string }[]
        >`select symbol,type from stash.holding where id=${id} and "user"=${owner} for update`,
    );
    if (
        source === "stash_pro" &&
        (row.type !== "crypto" || !["BTC", "ETH"].includes(row.symbol))
    )
        throw new DomainError("Pro pricing supports BTC and ETH holdings");
    await sql`update stash.holding set price_source=${source},price_observed_at=null,price_fx_date=null where id=${id} and "user"=${owner}`;
    if (source === "stash_pro") await applyCryptoPrices(sql, owner, id);

    return id;
}
