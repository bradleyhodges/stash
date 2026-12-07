import type { PlanSource } from "@repo/shared/budget/types";
import type { TransactionCategory } from "@repo/shared/transactions/types";

export const BUDGET_CATEGORIES: readonly TransactionCategory[] = [
    {
        id: "00000000000000000000000001",
        name: "Business",
        group: "Budget",
        colour: "#0f766e",
        icon: null,
        tablerIcon: "IconBriefcase",
    },
    {
        id: "00000000000000000000000002",
        name: "Hobbies",
        group: "Budget",
        colour: "#a16207",
        icon: null,
        tablerIcon: "IconPalette",
    },
    {
        id: "00000000000000000000000003",
        name: "Subscriptions",
        group: "Budget",
        colour: "#4338ca",
        icon: null,
        tablerIcon: "IconRepeat",
    },
    {
        id: "00000000000000000000000004",
        name: "Treats and wants",
        group: "Budget",
        colour: "#be185d",
        icon: null,
        tablerIcon: "IconGift",
    },
];

/** Synced category metadata takes precedence over built-in Budget choices. */
export const budgetCategoryCatalogue = (
    categories: readonly TransactionCategory[],
): TransactionCategory[] => {
    return [
        ...new Map(
            [...BUDGET_CATEGORIES, ...categories].map((category) => [
                category.name,
                category,
            ]),
        ).values(),
    ];
};

/** Source groups apply only until an item is assigned a transaction category. */
export const defaultBudgetCategory = (source: PlanSource): string => {
    switch (source) {
        case "liability":
            return "Loan repayments";
        case "employment":
            return "Salary";
        case "rental":
            return "Rental income";
        default:
            return "Uncategorised";
    }
};
