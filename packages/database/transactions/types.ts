import type { Frequency } from "../wealth/types";

export interface Transaction {
    id: string;
    connectionId: string;
    accountId: string;
    accountName: string;
    date: string | null;
    description: string;
    merchant: string;
    merchantId: string | null;
    amount: number | null;
    currency: string;
    status: string;
    category: string;
    categoryColour: string | null;
    categoryIcon: string | null;
    note: string;
    isTransfer: boolean;
    categorisedBy: "you" | "rule" | "bank";
    /** A linked source label; the original description is always retained separately. */
    presentation?: {
        label: string;
        kind: "transfer" | "salary" | "rental";
        logo: string | null;
        /** The named record in the title, when it has an owned destination. */
        link?: { prefix: string; name: string; href: string };
    };
}
export interface TransactionRule {
    id: string;
    name: string;
    pattern: string;
    category: string;
    direction: "any" | "income" | "expense";
    isTransfer: boolean;
    enabled: boolean;
}
export interface RecurringSuggestion {
    key: string;
    name: string;
    accountName: string;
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
    accounts: { id: string; name: string }[];
    page: number;
    limit: number;
    total: number;
}
export interface SuggestionState {
    suggestions: RecurringSuggestion[];
    sampleSize: number;
    limited: boolean;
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
      }
    | { action: "rule.save"; rule: TransactionRule }
    | { action: "rule.delete"; id: string }
    | { action: "recurring.accept" | "recurring.dismiss"; key: string };
