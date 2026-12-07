"use client";

import { Button } from "@repo/design-system/components/button";
import type { MetalPrices } from "@repo/shared/wealth/metals/types";
import { useQuery } from "@tanstack/react-query";
import type { JSX } from "react";
import { useState } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";
import { money } from "@/lib/wealth/format";
import type { Asset } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { Field } from "../forms/field";
import { FormGrid, FormSection } from "../forms/form-layout";
import { MoneyField, NumberField } from "../forms/number-field";
import { SelectField } from "../forms/select-field";
import { today } from "../forms/values";
import { metalPriceDateLabel, OTHER_ASSET_LABELS } from "./metal-value";
import {
    manualAssetValueHint,
    otherAssetValuation,
} from "./other-asset-valuation";

type OtherAssetType = NonNullable<Asset["other"]>["type"];

/** Every open editor shares the saved prices; this endpoint never fetches market prices. */
export const OtherAssetFields = ({ asset }: { asset?: Asset }): JSX.Element => {
    const { currency: defaultCurrency } = useInstanceIdentity();
    const [currency, setCurrency] = useState(
        asset?.currency ?? defaultCurrency,
    );
    const [type, setType] = useState<OtherAssetType>(
        asset?.other?.type ?? "other",
    );
    const [quantity, setQuantity] = useState(
        String(asset?.other?.quantityGrams ?? ""),
    );
    const isMetal = type !== "other";
    const query = useQuery<MetalPrices>({
        queryKey: ["wealth", "metal-prices", currency],
        enabled: isMetal,
        queryFn: async ({ signal }) => {
            const response = await fetch(
                `/api/wealth/metals?currency=${encodeURIComponent(currency)}`,
                {
                    signal,
                    cache: "no-store",
                },
            );
            if (!response.ok)
                throw new Error("Metal prices could not be loaded.");

            return response.json();
        },
        staleTime: 300_000,
        retry: false,
    });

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

            <OtherAssetValueFields
                asset={asset}
                type={type}
                quantity={quantity}
                defaultCurrency={currency}
                onCurrencyChange={setCurrency}
                query={query}
            />
        </>
    );
};

type MetalPriceQuery = ReturnType<typeof useQuery<MetalPrices>>;

/** Explain the cached quote, or how to value the asset while a quote is unavailable. */
const MetalPriceNotice = ({
    type,
    priceDate,
    query,
}: {
    type: OtherAssetType;
    priceDate: string | undefined;
    query: MetalPriceQuery;
}): React.JSX.Element => {
    // A cached observation remains usable if a background refresh fails.
    if (priceDate !== undefined)
        return (
            <div className="space-y-1 text-sm text-kumo-subtle">
                <p>{metalPriceDateLabel(priceDate)}</p>

                <p>
                    Updated daily from the metal price. This estimate excludes
                    dealer fees and any collectible value.
                </p>
            </div>
        );

    if (query.isLoading)
        return (
            <p role="status" className="text-sm text-kumo-subtle">
                Loading the latest daily metal price…
            </p>
        );

    return (
        <div className="space-y-2 text-sm text-kumo-subtle">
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
    );
};

/** Render the value, date and currency fields for the selected valuation source. */
const OtherAssetValueFields = ({
    asset,
    type,
    quantity,
    query,
    defaultCurrency,
    onCurrencyChange,
}: {
    asset?: Asset;
    type: OtherAssetType;
    quantity: string;
    query: MetalPriceQuery;
    defaultCurrency: string;
    onCurrencyChange: (currency: string) => void;
}): React.JSX.Element => {
    const {
        isMetal,
        price,
        priceDate,
        currency,
        estimate,
        unchangedManualAsset,
    } = otherAssetValuation(asset, type, quantity, query.data, defaultCurrency);

    return (
        <FormSection title="Value">
            <FormGrid>
                <MoneyField
                    name="purchaseValue"
                    label="Purchase value"
                    currency={isMetal ? currency : undefined}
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
                        currency={isMetal ? currency : undefined}
                        defaultValue={asset?.currentValue}
                        readOnly={unchangedManualAsset}
                        hint={manualAssetValueHint(
                            asset,
                            unchangedManualAsset,
                            isMetal,
                        )}
                    />
                )}
            </FormGrid>

            {isMetal && (
                <MetalPriceNotice
                    type={type}
                    priceDate={priceDate}
                    query={query}
                />
            )}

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

                {isMetal ? (
                    <Field
                        name="currency"
                        label="Currency"
                        value={currency}
                        readOnly
                        hint={`Uses cached ${currency} metal prices when available. New daily quotes follow the reporting currency.`}
                    />
                ) : (
                    <CurrencyField
                        key={`currency-${type}`}
                        value={currency}
                        onCurrencyChange={onCurrencyChange}
                    />
                )}
            </FormGrid>
        </FormSection>
    );
};
