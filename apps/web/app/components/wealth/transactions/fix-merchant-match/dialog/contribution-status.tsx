"use client";

import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import type { MerchantContributionDelivery } from "@/lib/transactions/merchant-correction";

import type { MerchantCorrectionManageCallback } from "./types";

/** Keep local undo separate from cancelling or withdrawing the shared example. */
export const ContributionStatus = ({
    delivery,
    busy,
    manage,
}: {
    delivery?: MerchantContributionDelivery | null;
    busy: boolean;
    manage: MerchantCorrectionManageCallback;
}): JSX.Element => (
    <div
        className="space-y-2 rounded-lg border border-kumo-line bg-kumo-tint p-3"
        key="contribution-status"
    >
        <p role="status">{deliveryMessage(delivery)}</p>

        {delivery?.state === "queued" &&
            delivery.attempts === 0 &&
            delivery.operation === "submit" && (
                <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void manage("cancel")}
                >
                    Cancel contribution
                </Button>
            )}

        {delivery?.state === "sent" && (
            <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void manage("withdraw")}
            >
                Withdraw transaction example
            </Button>
        )}
    </div>
);

/** Use separate status copy for local success, submission and withdrawal. */
const deliveryMessage = (
    delivery: MerchantContributionDelivery | null | undefined,
): string => {
    if (delivery?.state === "cancelled")
        return "Contribution cancelled before sending.";
    if (delivery?.state === "withdrawn")
        return "Transaction example withdrawn.";
    if (delivery?.state === "sent") return "Contribution sent to Stash.";
    if (delivery?.state === "failed")
        return delivery.operation === "withdraw"
            ? "The withdrawal could not be delivered."
            : "The contribution could not be delivered.";
    if (delivery?.operation === "withdraw") return "Withdrawal queued.";
    if (delivery?.errorCode === "rate_limited")
        return "Submission limit reached. Stash will retry automatically when the limit resets.";

    return "Contribution queued. Stash will send it in the background.";
};
