import "server-only";

import type {
    MetalPrices,
    MetalSymbol,
} from "@repo/shared/wealth/metals/types";
import { inTransaction } from "../../transaction";
import { instanceCurrency } from "./repository";

const METAL_TYPES_BY_SYMBOL = {
    XAU: "gold",
    XAG: "silver",
    XPT: "platinum",
} as const;

/** Read a record's cached currency, or the current default, without spending provider quota. */
export const readMetalPrices = async (
    requestedCurrency?: string,
): Promise<MetalPrices> => {
    return inTransaction(async (sql) => {
        const currency = requestedCurrency ?? (await instanceCurrency(sql));

        // Select the most recent observed quote for each metal in the requested currency
        const prices = await sql<
            {
                metal: MetalSymbol;
                price_per_gram: string;
                price_date: string;
                observed_at: string;
            }[]
        >`
            select distinct on(metal) metal,price_per_gram,price_date,observed_at from stash.precious_metal_price
            where currency=${currency} order by metal,observed_at desc,price_date desc`;

        return {
            currency,
            prices: prices.map((row) => ({
                type: METAL_TYPES_BY_SYMBOL[row.metal],
                pricePerGram: Number(row.price_per_gram),
                priceDate: row.price_date,
                observedAt: new Date(row.observed_at).toISOString(),
            })),
        };
    });
};
