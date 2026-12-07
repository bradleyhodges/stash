import type { BudgetColumn } from "@repo/shared/budget/editor-types";

export const COLUMN_LABELS: Record<BudgetColumn, string> = {
    amount: "Amount",
    percent: "Percent",
    merchant: "Payee",
    cadence: "Cadence",
    monthly: "Monthly",
    weekly: "Weekly",
    yearly: "Yearly",
    account: "Account",
    priority: "Priority",
    status: "Status",
};
