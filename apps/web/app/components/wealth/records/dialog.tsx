"use client";

import type { RecordDetail } from "@repo/shared/records/types";
import { useRouter } from "next/navigation";
import type { ReactElement } from "react";
import { EmploymentForm } from "../../income/employment/form";
import { RentalForm } from "../../income/rental/form";
import { AccountNicknameDialog } from "../accounts/nickname-dialog";
import { AssetDialog } from "../assets/asset-dialog";
import { AllocationDialog } from "../budget/allocation-dialog";
import { BudgetDialog } from "../budget/dialog";
import { GoalDialog } from "../goals/dialog";
import { PriceDialog } from "../investments/price-dialog";
import { LoanDialog } from "../liabilities/loan-dialog";
import { SuperDialog } from "../super/super-dialog";
import { RecordDetailsDialog } from "./details-dialog";
import { recordCollection } from "./navigation";

/** Opens the editor or read-only details for a record and restores its list on dismissal. */
export const RecordDialog = ({
    detail,
}: {
    detail: RecordDetail;
}): ReactElement => {
    const router = useRouter();
    const control = {
        initiallyOpen: true,
        url: false as const,
        onClose: () => router.replace(recordCollection(detail.kind)),
    };

    switch (detail.kind) {
        case "account":
            return (
                <AccountNicknameDialog {...control} account={detail.record} />
            );
        case "property":
        case "vehicle":
        case "asset":
            return (
                <AssetDialog
                    {...control}
                    kind={detail.record.kind}
                    asset={detail.record}
                    liabilities={detail.liabilities}
                />
            );
        case "liability":
            return (
                <LoanDialog
                    {...control}
                    loan={detail.record}
                    accounts={detail.accounts}
                />
            );
        case "employment":
            return (
                <EmploymentForm
                    {...control}
                    employment={detail.record}
                    state={detail.state}
                />
            );
        case "rental":
            return (
                <RentalForm
                    {...control}
                    rental={detail.record}
                    state={detail.state}
                />
            );
        case "holding":
            return <PriceDialog {...control} holding={detail.record} />;
        case "budget":
            return <BudgetDialog {...control} budget={detail.record} />;
        case "allocation":
            return (
                <AllocationDialog
                    {...control}
                    allocation={detail.record}
                    plan={detail.plan}
                />
            );
        case "goal":
            return <GoalDialog {...control} goal={detail.record} />;
        case "super":
            return <SuperDialog {...control} account={detail.record} />;
        case "employer":
        case "stripe":
            return (
                <RecordDetailsDialog
                    detail={detail}
                    onClose={control.onClose}
                />
            );
    }
};
