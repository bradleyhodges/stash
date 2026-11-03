import "server-only";

import { FX_CURRENCIES } from "@repo/shared/market/types";
import { inTransaction } from "../transaction";

/** A bounded cached DTO, safe to expose after session authentication. No provider calls or secrets. */
export async function readMarketPrices() {
    return inTransaction(async (sql) => {
        const rates = await sql<
            {
                currency: string;
                rate: string;
                date: string;
                observed_at: string;
            }[]
        >`select distinct on(currency) currency,rate::text,date,observed_at from stash.market_fx order by currency,date desc`;
        const quotes = await sql<
            {
                kind: "crypto" | "metal";
                symbol: string;
                price: string;
                observed_at: string;
            }[]
        >`select kind,symbol,price::text,observed_at from stash.market_quote order by kind,symbol limit 6`;

        return {
            source: "stash_pro" as const,
            base: "USD" as const,
            rates: FX_CURRENCIES.map((currency) => {
                const row = rates.find((item) => item.currency === currency);

                return {
                    currency,
                    rate: row?.rate ?? null,
                    date: row?.date ?? null,
                    asOf: row ? new Date(row.observed_at).toISOString() : null,
                };
            }),
            quotes: quotes.map((row) => ({
                kind: row.kind,
                symbol: row.symbol,
                price: row.price,
                currency: "USD" as const,
                unit:
                    row.kind === "crypto"
                        ? ("coin" as const)
                        : ("troy_ounce" as const),
                asOf: new Date(row.observed_at).toISOString(),
            })),
        };
    });
}
