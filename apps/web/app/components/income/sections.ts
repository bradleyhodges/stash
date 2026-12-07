export { INCOME_SECTIONS as incomeSections };

const INCOME_SECTIONS = {
    employment: "Employment",
    rental: "Rental income",
    receipts: "Receipts",
    rules: "Matching rules",
    stripe: "Stripe",
} as const;

export type IncomeSection = keyof typeof INCOME_SECTIONS;
