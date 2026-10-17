import type { TransactionIdentity } from "../budget-matching/types";
import type { MerchantDetails } from "../merchants/identity";
import type { RecordKind, RecordLink } from "../records/links";
import type { Frequency } from "../wealth/types";

export interface Transaction {
    href?: string;
    links?: { account: RecordLink };
    id: string;
    connectionId: string;
    accountId: string;
    accountName: string;
    accountLogo?: string | null;
    date: string | null;
    description: string;
    merchant: string;
    merchantId: string | null;
    merchantDetails?: MerchantDetails | null;
    budgetItemId?: string | null;
    amount: number | null;
    currency: string;
    status: string;
    category: string;
    categoryColour: string | null;
    categoryIcon: string | null;
    note: string;
    isTransfer: boolean;
    /** Confirmed display pairing; independent of the saved category or transfer override. */
    transfer?: {
        direction: "outgoing" | "incoming";
        counterpartId: string;
    };
    categorisedBy: "you" | "rule" | "bank";
    /** A linked source label; the original description is always retained separately. */
    presentation?: {
        label: string;
        kind: "transfer" | "salary" | "rental" | "bill";
        logo: string | null;
        logoDomain?: string | null;
        /** The named record in the title, when it has an owned destination. */
        link?: {
            prefix: string;
            name: string;
            href: string;
            id?: string;
            type?: RecordKind;
            logo?: string | null;
        };
    };
}
export interface TransactionRule {
    id: string;
    name: string;
    pattern: string;
    /** OR between groups; AND between the phrases in each group. */
    conditions?: string[][];
    category: string;
    direction: "any" | "income" | "expense";
    isTransfer: boolean;
    enabled: boolean;
}
export interface RecurringSuggestion {
    accountId?: string;
    links?: { account: RecordLink };
    key: string;
    name: string;
    accountName: string;
    accountLogo?: string | null;
    direction: "income" | "expense";
    amount: number;
    currency: string;
    frequency: Frequency;
    nextDue: string;
    occurrences: number;
    firstDate: string;
    lastDate: string;
    confidence: "high" | "medium";
}
export interface TransactionState {
    transactions: Transaction[];
    rules: TransactionRule[];
    categories: TransactionCategory[];
    accounts: {
        id: string;
        href?: string;
        name: string;
        lastFour?: string | null;
        institutionLogo?: string | null;
    }[];
    page: number;
    limit: number;
    total: number;
    /** Pagination counts a confirmed transfer pair as one entry. */
    totalEntries?: number;
}
/** Selectable category from an owned, active Redbark connection. */
export interface TransactionCategory {
    id: string;
    name: string;
    group: string;
    colour: string | null;
    icon: string | null;
    tablerIcon?: string | null;
}
export interface SuggestionState {
    suggestions: RecurringSuggestion[];
    sampleSize: number;
    limited: boolean;
}
/** Server-side evidence retained for acceptance; never taken from the request body. */
export interface RecurringSuggestionWithEvidence extends RecurringSuggestion {
    seedTransactions: TransactionIdentity[];
}
export type TransactionCommand =
    | {
          action: "annotate";
          connectionId: string;
          accountId: string;
          transactionId: string;
          category: string;
          note: string;
          isTransfer: boolean;
          budgetItemId?: string | null;
      }
    | { action: "rule.save"; rule: TransactionRule }
    | { action: "rule.delete"; id: string }
    | { action: "recurring.accept" | "recurring.dismiss"; key: string };
