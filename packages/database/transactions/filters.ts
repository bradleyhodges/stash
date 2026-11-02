import { z } from "zod";

import { receiptDate } from "../income/matching";

export const transactionDate = z.union([
    z.iso.date(),
    z.iso
        .datetime({ offset: true })
        .refine((value) => receiptDate(value) !== null),
]);
export const selectionFields = {
    account: z.string().max(200).default(""),
    accounts: z.array(z.string().min(1).max(200)).max(100).optional(),
    categories: z.array(z.string().min(1).max(100)).max(100).optional(),
    search: z.string().max(100).default(""),
    direction: z.enum(["any", "income", "expense"]).optional(),
};
export interface TransactionSelection {
    account?: string;
    accounts?: string[];
    categories?: string[];
    search?: string;
    direction?: "any" | "income" | "expense";
    from?: string;
    to?: string;
}

/** Repeated parameters preserve names containing commas and legacy account links. */
export function transactionQueryInput(params: URLSearchParams) {
    const result: Record<string, unknown> = Object.fromEntries(params);
    for (const key of ["accounts", "categories"])
        if (params.has(key)) result[key] = params.getAll(key);

    return result;
}

export function transactionQueryParams(
    filters: TransactionSelection & { page?: number; limit?: number },
) {
    const params = new URLSearchParams();
    for (const key of [
        "page",
        "limit",
        "search",
        "direction",
        "account",
        "accounts",
        "categories",
        "from",
        "to",
    ] as const) {
        const value = filters[key];
        if (Array.isArray(value)) {
            for (const entry of [...new Set(value)].sort())
                params.append(key, entry);
        } else if (value !== undefined && value !== "")
            params.set(key, String(value));
    }

    return params;
}

export function selectedAccounts(filters: TransactionSelection) {
    return [
        ...new Set([
            ...(filters.accounts ?? []),
            ...(filters.account ? [filters.account] : []),
        ]),
    ];
}

export function shiftFilterDay(day: string, days: number) {
    return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000)
        .toISOString()
        .slice(0, 10);
}

/** Calendar filters use Perth, matching the rest of Stash's bank reporting. */
export function filterDay(value: string) {
    return receiptDate(value) ?? "";
}

export function filterInstant(value: string, end = false) {
    return Date.parse(
        value.length === 10
            ? `${value}T${end ? "23:59:59.999" : "00:00:00"}+08:00`
            : value,
    );
}

export function validFilterRange(filters: TransactionSelection) {
    return (
        !filters.from ||
        !filters.to ||
        filterInstant(filters.from) <= filterInstant(filters.to, true)
    );
}

/** Date-only bank records match overlapping calendar days; zoned timestamps match exact instants. */
export function matchesTransactionDate(
    date: string | null,
    filters: TransactionSelection,
) {
    if (!filters.from && !filters.to) return true;
    if (!date || !receiptDate(date)) return false;
    if (date.length === 10)
        return (
            (!filters.from || date >= filterDay(filters.from)) &&
            (!filters.to || date <= filterDay(filters.to))
        );
    const instant = Date.parse(date);

    return (
        (!filters.from || instant >= filterInstant(filters.from)) &&
        (!filters.to || instant <= filterInstant(filters.to, true))
    );
}

export function matchesTransactionCategory(
    category: string,
    filters: TransactionSelection,
) {
    return (
        !filters.categories?.length ||
        filters.categories.some(
            (value) =>
                value.trim().toLocaleLowerCase("en-AU") ===
                category.trim().toLocaleLowerCase("en-AU"),
        )
    );
}
