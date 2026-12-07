import { wealthToday } from "@repo/database/wealth/reporting-date";
import type { MetalPrices } from "@repo/shared/wealth/metals/types";
import { parseMoney } from "@/lib/maskito";
import type { Asset } from "@/lib/wealth/types";
import { usesMetalPrice } from "./metal-value";

type OtherAssetValuation = {
    isMetal: boolean;
    price: MetalPrices["prices"][number] | undefined;
    priceDate: string | undefined;
    currency: string;
    estimate: string | number;
    unchangedManualAsset: boolean;
};

/** Value only with a matching quote, preserving the asset or open form's currency. */
export const otherAssetValuation = (
    asset: Asset | undefined,
    type: NonNullable<Asset["other"]>["type"],
    quantity: string,
    prices: MetalPrices | undefined,
    defaultCurrency: string = "AUD",
): OtherAssetValuation => {
    const isMetal = type !== "other";
    const currency = asset?.currency ?? defaultCurrency;
    const price =
        isMetal && prices?.currency === currency
            ? prices?.prices.find((entry) => entry.type === type)
            : undefined;
    const priceDate = price
        ? wealthToday(new Date(price.observedAt))
        : undefined;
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
};

/** Distinguish the existing dated valuation from an editable initial estimate. */
export const manualAssetValueHint = (
    asset: Asset | undefined,
    unchanged: boolean,
    isMetal: boolean,
):
    | "Latest saved value. Daily prices will be checked when you save."
    | "Use Record value to add a dated valuation."
    | "Enter your estimate until a daily metal price is available."
    | "Enter a realistic estimate of what the asset is worth." => {
    if (unchanged)
        return asset && usesMetalPrice(asset)
            ? "Latest saved value. Daily prices will be checked when you save."
            : "Use Record value to add a dated valuation.";

    return isMetal
        ? "Enter your estimate until a daily metal price is available."
        : "Enter a realistic estimate of what the asset is worth.";
};
