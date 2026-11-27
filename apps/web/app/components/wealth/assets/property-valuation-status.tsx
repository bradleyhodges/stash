"use client";

import { Timestamp } from "@repo/design-system/components/time";
import type { Asset } from "@repo/shared/wealth/types";

import { useInstanceEntitlements } from "@/lib/instance-services/entitlements";
import { dateLabel, money } from "@/lib/wealth/format";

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

/** Distinguish the provider's original AUD observation from the property's displayed financial value. */
export const PropertyValuationStatus = ({ asset }: { asset: Asset }) => {
    const entitlement = useInstanceEntitlements();
    const property = asset.property;
    const sync = property?.valuationSync;
    const estimate = sync?.estimate;
    if (!property?.realestatePropertyId && !estimate) return null;
    const pro =
        entitlement.data?.confirmed === true &&
        entitlement.data.features.includes("market_data");
    const confidence = estimate
        ? `${estimate.confidenceLevel[0]?.toUpperCase()}${estimate.confidenceLevel.slice(1)} confidence`
        : null;
    const status = !property?.automaticValuation
        ? "Monthly updates are off. You can record a valuation manually."
        : entitlement.isPending
          ? "Checking Pro subscription…"
          : !pro
            ? "Monthly checks are paused until Pro access is confirmed. Your saved value is unchanged."
            : sync?.lastErrorCode
              ? failedCheckMessage(sync.lastErrorCode)
              : sync?.lastCheckedAt
                ? "Monthly updates are on."
                : "Monthly updates are on. The first estimate is waiting to be checked.";

    return (
        <section
            aria-label="Automatic property valuation"
            className="space-y-2 border-t border-kumo-line px-5 py-4 text-sm"
        >
            {estimate && (
                <>
                    <p className="font-medium text-kumo-default">
                        realestate.com.au estimate ·{" "}
                        {dateLabel(estimate.lastUpdated)}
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
                        {confidence}
                        {asset.currency !== "AUD" &&
                            ` · Property value is in ${asset.currency}`}
                    </p>
                </>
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
