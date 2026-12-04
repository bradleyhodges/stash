import type { TransactionIdentity } from "@repo/shared/budget-matching/types";
import type { RecurringSuggestion } from "@repo/shared/transactions/types";

export const MAX_RECURRING_PAYMENT_SEEDS = 50;

/** Server-side evidence retained for acceptance; never taken from the request body. */
export interface RecurringSuggestionWithEvidence extends RecurringSuggestion {
    seedTransactions: TransactionIdentity[];
    /** Original decision identity, used only to recognise pre-upgrade decisions and requests. */
    legacyKey?: string;
    /** PostgreSQL row versions, in the same order as the income seed identities. */
    incomeSeedVersions?: string[];
}

/** Compatibility export; shared domain contracts live in @repo/shared. */
export * from "@repo/shared/transactions/types";
