import type { RecordDetail } from "@repo/shared/records/types";
import { publicAllocationPlan, publicResolvedAllocation } from "./budget";
import {
    publicEmployer,
    publicEmployment,
    publicIncomeState,
    publicRental,
    publicStripeConnection,
} from "./income";
import {
    publicAsset,
    publicBankAccount,
    publicBudget,
    publicGoal,
    publicHolding,
    publicLiability,
    publicSuperAccount,
} from "./wealth";

/** Server-rendered modal props use the same identity contract as JSON responses. */
export const publicRecordDetail = (detail: RecordDetail): RecordDetail => {
    switch (detail.kind) {
        case "account":
            return { ...detail, record: publicBankAccount(detail.record) };
        case "property":
        case "vehicle":
        case "asset":
            return {
                ...detail,
                record: publicAsset(detail.record),
                liabilities: detail.liabilities.map(publicLiability),
            };
        case "liability":
            return {
                ...detail,
                record: publicLiability(detail.record),
                accounts: detail.accounts.map(publicBankAccount),
            };
        case "employment":
            return {
                ...detail,
                record: publicEmployment(detail.record),
                state: publicIncomeState(detail.state),
            };
        case "rental":
            return {
                ...detail,
                record: publicRental(detail.record),
                state: publicIncomeState(detail.state),
            };
        case "employer":
            return { ...detail, record: publicEmployer(detail.record) };
        case "stripe":
            return { ...detail, record: publicStripeConnection(detail.record) };
        case "budget":
            return { ...detail, record: publicBudget(detail.record) };
        case "allocation":
            return {
                ...detail,
                record: publicResolvedAllocation(detail.record),
                plan: publicAllocationPlan(detail.plan),
            };
        case "goal":
            return { ...detail, record: publicGoal(detail.record) };
        case "holding":
            return { ...detail, record: publicHolding(detail.record) };
        case "super":
            return { ...detail, record: publicSuperAccount(detail.record) };
    }
};
