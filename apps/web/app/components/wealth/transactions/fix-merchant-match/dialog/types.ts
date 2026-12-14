import type { UseQueryResult } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";
import type {
    MerchantContributionDelivery,
    MerchantCorrectionPreview,
    MerchantReportDraft,
    MerchantSelection,
} from "@/lib/transactions/merchant-correction";
import type { Transaction } from "@/lib/transactions/types";
import type { MerchantLogoDraft } from "./assets";

export type CorrectionSelection = {
    target: MerchantSelection;
    name: string;
    canShare: boolean;
};

export type MerchantCorrectionDeliveryQuery = UseQueryResult<
    MerchantContributionDelivery | null,
    Error
>;

export type MerchantCorrectionPreviewQuery = UseQueryResult<
    MerchantCorrectionPreview,
    Error
>;

export type MerchantCorrectionManageCallback = (
    action: "undo" | "cancel" | "withdraw",
) => Promise<void>;

export type SetConsentTokenCallback = Dispatch<
    SetStateAction<string | undefined>
>;

export type SetSelectedCallback = Dispatch<
    SetStateAction<CorrectionSelection | undefined>
>;

export type SetSimilarCallback = (similar: boolean) => void;

export type SetReviewedCallback = (reviewed: ReviewedTransactionIds) => void;

export type ReviewedTransactionIds = string[];

export type MerchantCorrectionSharedClientProps = {
    transaction: Transaction;
    sharingAvailable: boolean;
    sharingEnabled: boolean;
    draft: MerchantReportDraft;
    setDraft: (draft: MerchantReportDraft) => void;
    active: MerchantCorrectionPreview["activeCorrection"] | null;
    undone: boolean;
    pending: boolean;
    manage: MerchantCorrectionManageCallback;
    delivery: MerchantCorrectionDeliveryQuery;
    openStep: (step: "report" | "confirm" | "complete") => void;
    select: (choice: CorrectionSelection) => void;
    logo?: MerchantLogoDraft;
    onDraftChange: (value: MerchantReportDraft) => void;
    onLogoChange: (value?: MerchantLogoDraft) => void;
    onContinue: (draft: MerchantReportDraft) => void;
    formId: string;
    selected: CorrectionSelection | undefined;
    setSelected: SetSelectedCallback;
};
