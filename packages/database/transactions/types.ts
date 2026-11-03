import type { TransactionIdentity } from "@repo/shared/budget-matching/types";
import type { RecurringSuggestion } from "@repo/shared/transactions/types";

/** Server-side evidence retained for acceptance; never taken from the request body. */
export interface RecurringSuggestionWithEvidence extends RecurringSuggestion {
    seedTransactions: TransactionIdentity[];
}

/** Compatibility export; shared domain contracts live in @repo/shared. */
export * from "@repo/shared/transactions/types";
