export const incomeSections = {
    employment: "Employment",
    rental: "Rental income",
    receipts: "Receipts",
    rules: "Matching rules",
    stripe: "Stripe",
} as const;
export type IncomeSection = keyof typeof incomeSections;
