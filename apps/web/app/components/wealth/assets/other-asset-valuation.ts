import type { MetalPrices } from "@repo/database/wealth/metals/types";
import { wealthToday } from "@repo/database/wealth/reporting-date";

import { parseMoney } from "@/lib/maskito";
import type { Asset } from "@/lib/wealth/types";

import { usesMetalPrice } from "./metal-value";

export function otherAssetValuation(
    asset: Asset | undefined,
    type: NonNullable<Asset["other"]>["type"],
    quantity: string,
    prices: MetalPrices | undefined,
) {
    const isMetal = type !== "other";
    const price = isMetal
        ? prices?.prices.find((entry) => entry.type === type)
        : undefined;
    const priceDate = price
        ? wealthToday(new Date(price.observedAt))
        : undefined;
    const currency = isMetal
        ? (prices?.currency ?? asset?.currency ?? "AUD")
        : (asset?.currency ?? "AUD");
    const grams = parseMoney(quantity);
    const estimate =
        price && quantity && Number.isFinite(grams) && grams > 0
            ? Math.round(price.pricePerGram * grams * 100) / 100
            : "";
    const unchangedManualAsset = Boolean(
        asset && type === (asset.other?.type ?? "other"),
    );

    return {
        isMetal,
        price,
        priceDate,
        currency,
        estimate,
        unchangedManualAsset,
    };
}

export function manualAssetValueHint(
    asset: Asset | undefined,
    unchanged: boolean,
    isMetal: boolean,
) {
    if (unchanged)
        return asset && usesMetalPrice(asset)
            ? "Latest saved value. Daily prices will be checked when you save."
            : "Use Record value to add a dated valuation.";

    return isMetal
        ? "Enter your estimate until a daily metal price is available."
        : "Enter a realistic estimate of what the asset is worth.";
}
