import type { PlanSource } from "./types";

/** Source groups apply only until an item is assigned a transaction category. */
export function defaultBudgetCategory(source: PlanSource): string {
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
}
