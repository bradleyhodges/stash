import "server-only";

import { METAL_TYPES } from "@repo/shared/wealth/metals/types";
import type { AssetInput, OtherAssetDetails } from "@repo/shared/wealth/types";
import type { Transaction } from "../../transaction";
import { wealthToday } from "../reporting-date";

/** Resolve authoritative values from the cache inside the asset's save transaction. */
export async function resolveOtherAsset(
    sql: Transaction,
    user: string,
    data: AssetInput,
    id?: string,
) {
    const [stored] = id
        ? await sql<
              {
                  asset_type: OtherAssetDetails["type"];
                  quantity_grams: string | null;
                  metal_price_id: string | null;
              }[]
          >`
        select asset_type,quantity_grams,metal_price_id from stash.other_asset where id=${id} and "user"=${user}`
        : [];
    const details = data.other ?? {
        type: stored?.asset_type ?? "other",
        quantityGrams: stored?.quantity_grams
            ? Number(stored.quantity_grams)
            : null,
    };
    if (details.type === "other")
        return {
            currentValue: data.currentValue,
            valuationDate: data.valuationDate,
            columns: {
                asset_type: "other",
                quantity_grams: null,
                metal_price_id: null,
            },
            automatic: false,
            changed: false,
        };
    // A reporting-currency change must not prevent editing existing holdings or
    // reinterpret their amounts. Only a quote in the asset's currency can value it.
    const [quote] = await sql<
        { id: string; value: string; observed_at: string }[]
    >`select id,
        round(price_per_gram*${details.quantityGrams}::numeric,2) as value,observed_at
        from stash.precious_metal_price where metal=${METAL_TYPES[details.type]} and currency=${data.currency}
        order by observed_at desc,price_date desc limit 1`;

    return {
        currentValue: quote ? Number(quote.value) : data.currentValue,
        valuationDate: quote
            ? wealthToday(new Date(quote.observed_at))
            : data.valuationDate,
        columns: {
            asset_type: details.type,
            quantity_grams: details.quantityGrams,
            metal_price_id: quote?.id ?? null,
        },
        automatic: Boolean(quote),
        changed:
            !stored ||
            stored.asset_type !== details.type ||
            Number(stored.quantity_grams) !== details.quantityGrams ||
            stored.metal_price_id !== quote?.id,
    };
}

/** Record an automatic valuation under the date used on the asset itself. */
export const recordMetalAssetValue = async (
    sql: Transaction,
    user: string,
    assetId: string,
    resolved: Awaited<ReturnType<typeof resolveOtherAsset>>,
): Promise<void> => {
    if (!resolved.automatic || !resolved.changed) return;

    await sql`insert into stash.asset_valuation("user",asset_id,kind,value,date,metal_price_id,quantity_grams)
        values(${user},${assetId},'other',${resolved.currentValue},${resolved.valuationDate}::date,${resolved.columns.metal_price_id},${resolved.columns.quantity_grams})
        on conflict(asset_id,date) where metal_price_id is not null do update set value=excluded.value,metal_price_id=excluded.metal_price_id,quantity_grams=excluded.quantity_grams`;
};
