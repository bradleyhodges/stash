export const budgetItemDialogSections = {
    details: "Details",
    notifications: "Notifications",
    payoff: "Accelerated payoff",
    additional: "Additional details",
} as const;
export type BudgetItemDialogSection = keyof typeof budgetItemDialogSections;
