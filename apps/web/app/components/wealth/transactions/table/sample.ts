import type { Transaction } from "@/lib/transactions/types";

// Synthetic records measure the real rows on the first visit without loading artwork.
export const TRANSACTION_SAMPLE: Transaction[] = [
    "Groceries",
    "Utility payment",
    "Salary deposit",
].map((description) => ({
    id: description,
    connectionId: "sample",
    accountId: "sample",
    accountName: "Everyday account",
    date: "2000-01-15",
    description,
    merchant: "",
    merchantId: null,
    amount: description === "Salary deposit" ? 1234.56 : -123.45,
    currency: "AUD",
    status: "posted",
    category: "Household",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
}));
