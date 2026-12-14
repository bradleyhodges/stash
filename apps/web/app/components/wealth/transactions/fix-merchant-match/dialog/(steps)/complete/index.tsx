import { m } from "motion/react";
import type { MerchantCorrectionResult } from "@/lib/transactions/merchant-correction";
import { ContributionStatus } from "../../contribution-status";
import { STEP_ANIMATE_CONFIG, STEP_CLASSNAME } from "../../index";
import type { MerchantCorrectionSharedClientProps } from "../../types";
import { MerchantCard } from "../confirm/merchant-card";

export const MerchantCorrectionCompleteStep = ({
    undone,
    selected,
    result,
    delivery,
    pending,
    manage,
}: Pick<
    MerchantCorrectionSharedClientProps,
    "undone" | "selected" | "delivery" | "pending" | "manage"
> & {
    result: MerchantCorrectionResult;
}) => {
    return (
        <m.div
            {...STEP_ANIMATE_CONFIG}
            className={STEP_CLASSNAME}
            key="complete-step-animate"
        >
            <MerchantCard
                name={
                    undone
                        ? "Local change undone"
                        : (selected?.name ?? "Merchant updated")
                }
                success
            />

            {!undone && (
                <p role="status">
                    {result.similarCount
                        ? `This transaction and ${result.similarCount} similar transactions were updated.`
                        : "This transaction was updated."}
                </p>
            )}

            {result.contributionQueued && (
                <ContributionStatus
                    delivery={delivery.data}
                    busy={pending}
                    manage={manage}
                />
            )}
        </m.div>
    );
};
