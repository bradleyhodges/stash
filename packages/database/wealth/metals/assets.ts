import "server-only";

import { METAL_TYPES } from "@repo/shared/wealth/metals/types";
import type { AssetInput, OtherAssetDetails } from "@repo/shared/wealth/types";
import type { Transaction } from "../../transaction";
import { wealthToday } from "../reporting-date";

interface ResolvedOtherAsset {
    currentValue: number;
    valuationDate: string | null;
    historyDate: string | null;
    columns: {
        asset_type: OtherAssetDetails["type"];
        quantity_grams: number | null;
        metal_price_id: string | null;
    };
    automatic: boolean;
}

/**
 * Resolves an asset's cached quote and the effective date for any new history entry.
 *
 * @param sql - The transaction that saves the asset and its valuation.
 * @param user - The owner of the holding.
 * @param data - The submitted asset details.
 * @param id - The existing holding when updating an asset.
 *
 * @returns Storage columns, valuation metadata and the pending history date.
 */
export const resolveOtherAsset = async (
    sql: Transaction,
    user: string,
    data: AssetInput,
    id?: string,
): Promise<ResolvedOtherAsset> => {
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

    // Keep the saved quantity when an older caller omits the metal details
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
            historyDate: null,
            columns: {
                asset_type: "other",
                quantity_grams: null,
                metal_price_id: null,
            },
            automatic: false,
        };

    // Value the holding in its own currency regardless of the owner's reporting currency
    const [quote] = await sql<
        { id: string; value: string; observed_at: string }[]
    >`select id,
        round(price_per_gram*${details.quantityGrams}::numeric,2) as value,observed_at
        from stash.precious_metal_price where metal=${METAL_TYPES[details.type]} and currency=${data.currency}
        order by observed_at desc,price_date desc limit 1`;

    const quoteDate = quote ? wealthToday(new Date(quote.observed_at)) : null;
    const holdingChanged =
        stored !== undefined &&
        (stored.asset_type !== details.type ||
            Number(stored.quantity_grams) !== details.quantityGrams);
    const valuationChanged =
        !stored || holdingChanged || stored.metal_price_id !== quote?.id;
    let historyDate = valuationChanged ? quoteDate : null;

    // A change to the holding takes effect today even when its cached quote is older
    if (historyDate && holdingChanged) {
        const today = wealthToday();
        if (today > historyDate) historyDate = today;
    }

    return {
        currentValue: quote ? Number(quote.value) : data.currentValue,
        valuationDate: quoteDate ?? data.valuationDate,
        historyDate,
        columns: {
            asset_type: details.type,
            quantity_grams: details.quantityGrams,
            metal_price_id: quote?.id ?? null,
        },
        automatic: Boolean(quote),
    };
};

/** Writes a new daily snapshot without changing older quantities held. */
export const recordMetalAssetValue = async (
    sql: Transaction,
    user: string,
    assetId: string,
    resolved: ResolvedOtherAsset,
): Promise<void> => {
    if (!resolved.historyDate) return;

    await sql`insert into stash.asset_valuation("user",asset_id,kind,value,date,metal_price_id,quantity_grams)
        values(${user},${assetId},'other',${resolved.currentValue},${resolved.historyDate}::date,${resolved.columns.metal_price_id},${resolved.columns.quantity_grams})
        on conflict(asset_id,date) where metal_price_id is not null do update set value=excluded.value,metal_price_id=excluded.metal_price_id,quantity_grams=excluded.quantity_grams`;
};
