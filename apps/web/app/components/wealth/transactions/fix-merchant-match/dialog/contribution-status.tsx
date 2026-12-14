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

        {delivery?.canWithdraw !== false &&
            (delivery?.state === "sent" ||
                (delivery?.state === "failed" &&
                    delivery.operation === "withdraw")) && (
                <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void manage("withdraw")}
                >
                    {delivery.state === "failed"
                        ? "Retry withdrawal"
                        : "Withdraw transaction example"}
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
    if (delivery?.state === "failed") {
        if (delivery.operation === "withdraw")
            return "The withdrawal could not be delivered.";

        // A later rejection cannot rule out an earlier attempt reaching the hosted service
        if (
            delivery.attempts === 1 &&
            delivery.errorCode?.startsWith("rejected_")
        )
            return "The contribution could not be delivered.";

        return "Stash couldn’t confirm whether the contribution was received.";
    }
    if (delivery?.operation === "withdraw") return "Withdrawal queued.";
    if (delivery?.errorCode === "rate_limited")
        return "Submission limit reached. Stash will retry automatically when the limit resets.";

    return "Contribution queued. Stash will send it in the background.";
};
