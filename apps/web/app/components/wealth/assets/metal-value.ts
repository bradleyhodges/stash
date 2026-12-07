import { wealthToday } from "@repo/database/wealth/reporting-date";
import { dateLabel } from "@/lib/wealth/format";
import type { Asset } from "@/lib/wealth/types";

export const OTHER_ASSET_LABELS = {
    gold: "Gold",
    silver: "Silver",
    platinum: "Platinum",
    other: "Other",
} as const;

export const usesMetalPrice = (asset: Asset): boolean => {
    return (
        asset.kind === "other" &&
        asset.other !== undefined &&
        asset.other.type !== "other" &&
        (asset.valuationSource === "goldapi" ||
            asset.valuationSource === "stash_pro")
    );
};

/** Keep the market date visible when the daily price refresh is delayed. */
export const metalPriceDateLabel = (
    date: string | null,
    now: Date = new Date(),
): string => {
    if (!date) return "Price date unavailable";
    const days = Math.floor(
        (Date.parse(`${wealthToday(now)}T00:00:00Z`) -
            Date.parse(`${date}T00:00:00Z`)) /
            86_400_000,
    );

    return `Price from ${dateLabel(date)}${days > 1 ? ` · ${days} days old` : ""}`;
};
