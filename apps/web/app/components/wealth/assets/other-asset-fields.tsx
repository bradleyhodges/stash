"use client";

import type { MetalPrices } from "@repo/database/wealth/metals/types";
import { wealthToday } from "@repo/database/wealth/reporting-date";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { parseMoney } from "@/lib/maskito";
import { money } from "@/lib/wealth/format";
import type { Asset } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { today } from "../forms/values";
import {
    metalPriceDateLabel,
    OTHER_ASSET_LABELS,
    usesMetalPrice,
} from "./metal-value";

type OtherAssetType = NonNullable<Asset["other"]>["type"];

/** Every open editor shares the saved prices; this endpoint never fetches market prices. */
export function OtherAssetFields({ asset }: { asset?: Asset }) {
    const [type, setType] = useState<OtherAssetType>(
        asset?.other?.type ?? "other",
    );
    const [quantity, setQuantity] = useState(
        String(asset?.other?.quantityGrams ?? ""),
    );
    const isMetal = type !== "other";
    const query = useQuery<MetalPrices>({
        queryKey: ["wealth", "metal-prices"],
        enabled: isMetal,
        queryFn: async ({ signal }) => {
            const response = await fetch("/api/wealth/metals", {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error("Metal prices could not be loaded.");
            return response.json();
        },
        staleTime: 300_000,
        retry: false,
    });
    const price = isMetal
        ? query.data?.prices.find((entry) => entry.type === type)
        : undefined;
    const priceDate = price
        ? wealthToday(new Date(price.observedAt))
        : undefined;
    const currency = isMetal
        ? (query.data?.currency ?? asset?.currency ?? "AUD")
        : (asset?.currency ?? "AUD");
    const grams = parseMoney(quantity);
    const estimate =
        price && quantity && Number.isFinite(grams) && grams > 0
            ? Math.round(price.pricePerGram * grams * 100) / 100
            : "";
    const unchangedManualAsset = Boolean(
        asset && type === (asset.other?.type ?? "other"),
    );

    return (
        <>
            <FormSection title="Asset type">
                <FormGrid>
                    <SelectField
                        name="otherType"
                        label="Type"
                        value={type}
                        onValueChange={(value) =>
                            setType(value as OtherAssetType)
                        }
                    >
                        {Object.entries(OTHER_ASSET_LABELS).map(
                            ([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ),
                        )}
                    </SelectField>
                    {isMetal && (
                        <NumberField
                            name="quantityGrams"
                            label="Quantity in grams"
                            suffix="g"
                            decimals={6}
                            min={0.000001}
                            max={1_000_000}
                            value={quantity}
                            onChange={(event) =>
                                setQuantity(event.currentTarget.value)
                            }
                            required
                            hint="Use the weight of the pure metal, excluding packaging or other materials."
                        />
                    )}
                </FormGrid>
            </FormSection>
            <FormSection title="Value">
                <FormGrid>
                    <MoneyField
                        name="purchaseValue"
                        label="Purchase value"
                        currency={currency}
                        defaultValue={asset?.purchaseValue}
                    />
                    {price ? (
                        <MoneyField
                            name="currentValue"
                            label="Estimated metal value"
                            currency={currency}
                            value={estimate}
                            readOnly
                            placeholder="Enter quantity"
                            hint={`${money(price.pricePerGram, currency)} per gram`}
                        />
                    ) : (
                        <MoneyField
                            key={`manual-${type}`}
                            name="currentValue"
                            label="Current value"
                            currency={currency}
                            defaultValue={asset?.currentValue}
                            readOnly={unchangedManualAsset}
                            hint={
                                unchangedManualAsset
                                    ? asset && usesMetalPrice(asset)
                                        ? "Latest saved value. Daily prices will be checked when you save."
                                        : "Use Record value to add a dated valuation."
                                    : isMetal
                                      ? "Enter your estimate until a daily metal price is available."
                                      : "Enter a realistic estimate of what the asset is worth."
                            }
                        />
                    )}
                </FormGrid>
                {isMetal &&
                    (price ? (
                        <div className="space-y-1 text-kumo-subtle text-sm">
                            <p>{metalPriceDateLabel(priceDate ?? null)}</p>
                            <p>
                                Updated daily from the metal price. This
                                estimate excludes dealer fees and any
                                collectible value.
                            </p>
                        </div>
                    ) : query.isLoading ? (
                        <p role="status" className="text-kumo-subtle text-sm">
                            Loading the latest daily metal price…
                        </p>
                    ) : (
                        <div className="space-y-2 text-kumo-subtle text-sm">
                            <p>
                                {query.isError
                                    ? "Metal prices could not be loaded. Use a dated estimate for now; the latest available price will be checked when you save."
                                    : `A daily ${OTHER_ASSET_LABELS[type].toLowerCase()} price is not available yet. Use a dated estimate for now.`}
                            </p>
                            {query.isError && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    onClick={() => void query.refetch()}
                                >
                                    Retry loading prices
                                </Button>
                            )}
                        </div>
                    ))}
                <FormGrid>
                    {price ? (
                        <Field
                            name="valuationDate"
                            label="Price date"
                            type="date"
                            value={priceDate}
                            readOnly
                        />
                    ) : (
                        <Field
                            key={`date-${type}`}
                            name="valuationDate"
                            label="Valuation date"
                            type="date"
                            max={today()}
                            defaultValue={asset?.valuationDate ?? today()}
                            readOnly={unchangedManualAsset}
                            required
                        />
                    )}
                    {isMetal && query.data ? (
                        <Field
                            name="currency"
                            label="Currency"
                            value={currency}
                            readOnly
                            hint={`Daily metal prices are quoted in ${currency}.`}
                        />
                    ) : (
                        <CurrencyField
                            key={`currency-${type}`}
                            value={currency}
                        />
                    )}
                </FormGrid>
            </FormSection>
        </>
    );
}
