"use client";

import { m } from "motion/react";
import { STEP_ANIMATE_CONFIG, STEP_CLASSNAME } from "../../index";
import { MerchantReview } from "../../review";
import type {
    MerchantCorrectionPreviewQuery,
    MerchantCorrectionSharedClientProps,
    ReviewedTransactionIds,
    SetConsentTokenCallback,
    SetReviewedCallback,
    SetSimilarCallback,
} from "../../types";
import { MerchantCard } from "./merchant-card";

export const MerchantCorrectionConfirmStep = ({
    transaction,
    selected,
    logo,
    preview,
    sharedReport,
    sharingEnabled,
    share,
    similar,
    reviewed,
    setConsentToken,
    setSimilar,
    setReviewed,
    exampleToken,
}: Pick<
    MerchantCorrectionSharedClientProps,
    "selected" | "logo" | "sharingEnabled" | "transaction"
> & {
    similar: boolean;
    reviewed: ReviewedTransactionIds;
    preview: MerchantCorrectionPreviewQuery;
    sharedReport: boolean;
    share: boolean;
    setConsentToken: SetConsentTokenCallback;
    setSimilar: SetSimilarCallback;
    setReviewed: SetReviewedCallback;
    exampleToken: string | undefined;
}) => {
    return (
        <m.div
            {...STEP_ANIMATE_CONFIG}
            key="confirm-step-animate"
            className={STEP_CLASSNAME}
        >
            <MerchantCard name={selected?.name ?? ""} logo={logo} />

            <MerchantReview
                preview={preview.data}
                loading={preview.isFetching}
                retry={
                    preview.isError ? () => void preview.refetch() : undefined
                }
                reporting={sharedReport}
                sharingEnabled={sharingEnabled}
                share={share}
                similar={similar}
                reviewed={reviewed}
                logoName={logo?.file.name}
                previousMerchant={transaction.merchant}
                onShare={(checked) =>
                    setConsentToken(checked ? exampleToken : undefined)
                }
                onSimilar={setSimilar}
                onReview={setReviewed}
            />
        </m.div>
    );
};
