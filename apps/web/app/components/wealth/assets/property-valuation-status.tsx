"use client";

import { Timestamp } from "@repo/design-system/components/time";
import type { PropertyValueResponse } from "@repo/shared/wealth/property-valuations";
import type { Asset, PropertyDetails } from "@repo/shared/wealth/types";
import { useInstanceEntitlements } from "@/lib/instance-services/entitlements";
import { dateLabel, money } from "@/lib/wealth/format";

/** Distinguish the provider's original AUD observation from the property's displayed financial value. */
export const PropertyValuationStatus = ({
    asset,
}: {
    asset: Asset;
}): React.JSX.Element | null => {
    const entitlement = useInstanceEntitlements();
    const property = asset.property;
    const sync = property?.valuationSync;
    const estimate = sync?.estimate;
    if (!property?.realestatePropertyId && !estimate) return null;

    const pro =
        entitlement.data?.confirmed === true &&
        entitlement.data.features.includes("market_data");
    const status = valuationStatusMessage(
        property?.automaticValuation,
        entitlement.isPending,
        pro,
        sync,
    );

    return (
        <section
            aria-label="Automatic property valuation"
            className="space-y-2 border-t border-kumo-line px-5 py-4 text-sm"
        >
            {estimate && (
                <PropertyEstimate
                    estimate={estimate}
                    currency={asset.currency}
                />
            )}

            <p className="text-pretty text-kumo-subtle">{status}</p>

            {sync?.lastCheckedAt && (
                <p className="text-xs text-kumo-subtle">
                    Last checked{" "}
                    <Timestamp value={sync.lastCheckedAt} tooltip={false} />
                    {property?.automaticValuation &&
                        pro &&
                        sync.nextCheckAt && (
                            <>
                                {sync.lastErrorCode
                                    ? " · Retry from "
                                    : " · Next check from "}

                                <Timestamp
                                    value={sync.nextCheckAt}
                                    tooltip={false}
                                />
                            </>
                        )}
                </p>
            )}
        </section>
    );
};

/** Explain failed checks without exposing upstream codes or suggesting that the saved value changed. */
const failedCheckMessage = (code: string): string => {
    if (code === "provider_rate_limited")
        return "Realestate.com.au is limiting valuation requests. Stash will retry automatically. You can record a manual valuation in the meantime.";
    if (code === "rate_limited")
        return "The valuation service is limiting requests. Stash will retry automatically. You can record a manual valuation in the meantime.";
    if (code === "fx_unavailable")
        return "A recent exchange rate is unavailable. Your saved value is unchanged; Stash will try again.";
    if (code === "data_unavailable")
        return "No estimate is available for this address. Your saved value is unchanged; you can still record a valuation manually.";
    if (
        [
            "subscription_required",
            "invalid_credentials",
            "invalid_license",
            "license_revoked",
            "not_activated",
        ].includes(code)
    )
        return "Monthly checks are paused until Pro access is restored. Your saved value is unchanged.";

    return "The last check could not finish. Your saved value is unchanged; Stash will try again.";
};

/** Resolve the monthly check message in the order that each condition affects the owner. */
const valuationStatusMessage = (
    automaticValuation: boolean | undefined,
    checkingEntitlement: boolean,
    hasMarketData: boolean,
    sync: PropertyDetails["valuationSync"],
): string => {
    if (!automaticValuation)
        return "Monthly updates are off. You can record a valuation manually.";
    if (checkingEntitlement) return "Checking Pro subscription.";
    if (!hasMarketData)
        return "Monthly checks are paused until Pro access is confirmed. Your saved value is unchanged.";
    if (sync?.lastErrorCode) return failedCheckMessage(sync.lastErrorCode);
    if (sync?.lastCheckedAt) return "Monthly updates are on.";

    return "Monthly updates are on. The first estimate is waiting to be checked.";
};

/** Display the provider's quote in AUD even when the property is tracked in another currency. */
const PropertyEstimate = ({
    estimate,
    currency,
}: {
    estimate: PropertyValueResponse;
    currency: string;
}): React.JSX.Element => {
    const confidence = estimate.confidenceLevel;

    return (
        <>
            <p className="font-medium text-kumo-default">
                realestate.com.au estimate · {dateLabel(estimate.lastUpdated)}
            </p>

            <dl className="space-y-1 text-kumo-subtle">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <dt>Source midpoint (AUD)</dt>

                    <dd className="font-medium text-kumo-default tabular-nums">
                        {money(estimate.midRangeValue, "AUD", true)}
                    </dd>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <dt>Source range (AUD)</dt>

                    <dd className="tabular-nums">
                        {money(estimate.lowRangeValue, "AUD", true)} to{" "}
                        {money(estimate.highRangeValue, "AUD", true)}
                    </dd>
                </div>
            </dl>

            <p className="text-kumo-subtle">
                {confidence[0]?.toUpperCase()}
                {confidence.slice(1)} confidence
                {currency !== "AUD" && ` · Property value is in ${currency}`}
            </p>
        </>
    );
};
