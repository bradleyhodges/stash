import type { RecordLink } from "../records/links";
import type { Transaction } from "../transactions/types";
import type { Frequency } from "../wealth/types";

export const MAX_BILL_MATCHING_PAYMENTS = 50;

export interface TransactionIdentity {
    links?: { account: RecordLink };
    connectionId: string;
    accountId: string;
    transactionId: string;
}
export interface BillConditions {
    currency: string;
    merchantId: string | null;
    merchantName: string | null;
    merchantNames?: string[];
    amount: number | null;
    amountTolerance: number;
    intervalDays: number | null;
    intervalToleranceDays: number;
    descriptionKeywords: string[];
}
export interface BillAccountConditions {
    transfersOnly?: boolean;
    fromAccountIds?: string[];
    toAccountIds?: string[];
}
export interface BillPaymentPrefill {
    amount: number;
    merchant: string | null;
    frequency: Frequency | null;
    nextDue: string | null;
}
export interface BillMatchingSuggestion extends BillConditions {
    prefill: BillPaymentPrefill;
}
export interface BillMatchingRule
    extends BillConditions,
        BillAccountConditions {
    links?: { source: RecordLink | null };
    id: string;
    sourceKey: string;
    name: string;
    enabled: boolean;
    seedTransactions: TransactionIdentity[];
}
export interface BillMatchingState {
    rules: BillMatchingRule[];
    accounts?: BillMatchingAccount[];
    /** Rules stay removable when their source becomes unavailable or changes currency. */
    sourceIssues: Record<string, string>;
}
export interface BillMatchingAccount {
    id: string;
    name: string;
    lastFour: string | null;
    institutionLogo: string | null;
}
export interface BillMatchingStatus {
    status: "needs_matching" | "paid" | "not_paid";
    ruleId: string | null;
    transactionCount: number;
    amount: number;
    lastPaidDate: string | null;
}
export type BillTransaction = Pick<
    Transaction,
    | "id"
    | "connectionId"
    | "accountId"
    | "date"
    | "description"
    | "merchant"
    | "merchantId"
    | "amount"
    | "currency"
    | "status"
    | "isTransfer"
    | "transferDestinationAccountId"
>;
/** Identifies a provider transaction across connections and accounts without delimiter collisions. */
export const billTransactionKey = (row: TransactionIdentity): string =>
    JSON.stringify([row.connectionId, row.accountId, row.transactionId]);
