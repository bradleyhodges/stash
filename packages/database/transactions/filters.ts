import { z } from "zod";
import { receiptDate } from "../income/matching";

const MILLISECONDS_PER_DAY = 86_400_000;

const REPEATED_FILTER_KEYS = ["accounts", "categories"] as const;

const FILTER_KEYS = [
    "page",
    "limit",
    "search",
    "direction",
    "account",
    "accounts",
    "categories",
    "from",
    "to",
] as const;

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
export const transactionQueryInput = (
    params: URLSearchParams,
): Record<string, unknown> => {
    const result: Record<string, unknown> = Object.fromEntries(params);
    for (const key of REPEATED_FILTER_KEYS)
        if (params.has(key)) result[key] = params.getAll(key);

    return result;
};

/** Serializes filters in a stable order for equivalent selections. */
export const transactionQueryParams = (
    filters: TransactionSelection & { page?: number; limit?: number },
): URLSearchParams => {
    const params = new URLSearchParams();
    for (const key of FILTER_KEYS) {
        const value = filters[key];

        // Canonicalize multi-select values while preserving the legacy single-account field
        if (Array.isArray(value)) {
            for (const entry of [...new Set(value)].sort())
                params.append(key, entry);
        } else if (value !== undefined && value !== "")
            params.set(key, String(value));
    }

    return params;
};

/** Combines current selections with the account from a legacy link. */
export const selectedAccounts = (filters: TransactionSelection): string[] => [
    ...new Set([
        ...(filters.accounts ?? []),
        ...(filters.account ? [filters.account] : []),
    ]),
];

export const shiftFilterDay = (day: string, days: number): string =>
    new Date(Date.parse(`${day}T00:00:00Z`) + days * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);

/** Calendar filters use Perth, matching the rest of Stash's bank reporting. */
export const filterDay = (value: string): string => receiptDate(value) ?? "";

/** Resolves date-only bounds to the start or inclusive end of the Perth day. */
export const filterInstant = (value: string, end: boolean = false): number =>
    Date.parse(
        value.length === 10
            ? `${value}T${end ? "23:59:59.999" : "00:00:00"}+08:00`
            : value,
    );

export const validFilterRange = (filters: TransactionSelection): boolean =>
    !filters.from ||
    !filters.to ||
    filterInstant(filters.from) <= filterInstant(filters.to, true);

/** Date-only bank records match overlapping calendar days; zoned timestamps match exact instants. */
export const matchesTransactionDate = (
    date: string | null,
    filters: TransactionSelection,
): boolean => {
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
};

/** Compares selected category names using the reporting locale. */
export const matchesTransactionCategory = (
    category: string,
    filters: TransactionSelection,
): boolean =>
    !filters.categories?.length ||
    filters.categories.some(
        (value) =>
            value.trim().toLocaleLowerCase("en-AU") ===
            category.trim().toLocaleLowerCase("en-AU"),
    );
