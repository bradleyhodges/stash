import type { MetalPrices } from "@repo/shared/wealth/metals/types";
import { describe, expect, it } from "vitest";

import {
    manualAssetValueHint,
    otherAssetValuation,
} from "../../app/components/wealth/assets/other-asset-valuation";
import {
    calendarDate,
    dateFromDisplay,
} from "../../app/components/wealth/forms/date-values";
import type { Asset } from "./types";

const asset: Asset = {
    id: "asset",
    kind: "other",
    name: "Gold",
    currency: "AUD",
    purchaseValue: 2000,
    currentValue: 2500,
    valuationDate: "2026-10-09",
    valuationSource: "goldapi",
    other: { type: "gold", quantityGrams: 31.103476 },
    isPrimaryResidence: false,
    liabilityIds: [],
};
const prices: MetalPrices = {
    currency: "AUD",
    prices: [
        {
            type: "gold",
            pricePerGram: 150.255,
            priceDate: "2026-10-17",
            observedAt: "2026-10-17T08:00:00Z",
        },
    ],
};

describe("separated metal valuation model", () => {
    it("rounds the matching quote and preserves the provider currency and observation date", () => {
        expect(otherAssetValuation(asset, "gold", "2", prices)).toMatchObject({
            estimate: 300.51,
            currency: "AUD",
            priceDate: "2026-10-17",
            unchangedManualAsset: true,
        });
    });
    it.each(["", "0", "-1"])(
        "does not invent a value for quantity %s",
        (quantity) => {
            expect(
                otherAssetValuation(asset, "gold", quantity, prices).estimate,
            ).toBe("");
        },
    );
    it("retains manual values when no matching daily quote is available", () => {
        expect(otherAssetValuation(asset, "silver", "2", prices)).toMatchObject(
            { estimate: "", price: undefined, unchangedManualAsset: false },
        );
        expect(manualAssetValueHint(asset, true, true)).toContain(
            "Latest saved value",
        );
        expect(manualAssetValueHint(asset, false, true)).toContain(
            "Enter your estimate",
        );
    });
});

it("preserves civil date parsing after separating the date utilities", () => {
    expect(dateFromDisplay("29/02/2024")).toBe("2024-02-29");
    expect(dateFromDisplay("29/02/2025")).toBe("");
    expect(calendarDate("2024-02-29")?.getDate()).toBe(29);
});
