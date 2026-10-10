import type { Transaction } from "./types";

export const exportFormats = ["csv", "json", "txt"] as const;
export type TransactionExportFormat = (typeof exportFormats)[number];

/** Stable export fields use major currency units and the effective reviewed/rule category. */
export function exportRecord(row: Transaction) {
    return {
        transaction_id: row.id,
        connection_id: row.connectionId,
        account_id: row.accountId,
        account: row.accountName,
        date: row.date,
        merchant: row.merchant,
        description: row.description,
        amount: row.amount,
        currency: row.currency,
        category: row.category,
        status: row.status,
        note: row.note,
        is_transfer: row.isTransfer,
        categorised_by: row.categorisedBy,
    };
}
const columns = [
    "transaction_id",
    "connection_id",
    "account_id",
    "account",
    "date",
    "merchant",
    "description",
    "amount",
    "currency",
    "category",
    "status",
    "note",
    "is_transfer",
    "categorised_by",
] as const;

function spreadsheetCell(value: unknown) {
    if (value === null || value === undefined) return "";
    const text = String(value);
    // Quoting alone does not prevent spreadsheets from evaluating formulas.
    return typeof value === "string" && /^\s*[=+@-]/.test(text)
        ? `'${text}`
        : text;
}

/** TSV escapes control characters so each record occupies exactly one physical line. */
export function serializeTransactions(
    rows: Transaction[],
    format: TransactionExportFormat,
) {
    const records = rows.map(exportRecord);
    if (format === "json") return JSON.stringify(records, null, 2);
    const delimiter = format === "csv" ? "," : "\t";
    const cell = (value: unknown) => {
        const text = spreadsheetCell(value);
        if (format === "txt")
            return text
                .replace(/\\/g, "\\\\")
                .replace(/\t/g, "\\t")
                .replace(/\r/g, "\\r")
                .replace(/\n/g, "\\n");
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    return `${format === "csv" ? "\uFEFF" : ""}${[columns.join(delimiter), ...records.map((record) => columns.map((key) => cell(record[key])).join(delimiter))].join("\r\n")}\r\n`;
}
