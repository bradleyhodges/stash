import type { BudgetColumn } from "@repo/database/budget/editor-types";
export const columnLabels: Record<BudgetColumn, string> = {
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
