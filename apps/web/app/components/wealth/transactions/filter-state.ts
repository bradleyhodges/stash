import {
    selectedAccounts,
    transactionQueryInput,
    transactionQueryParams,
} from "@repo/database/transactions/filters";
import { datePresets, presetRange } from "@/lib/transactions/date-range";
import { transactionFilters } from "@/lib/transactions/schemas";
import type { TransactionFilterState } from "./filters";

/** Resolve saved URL selections, retaining unbounded history when explicitly requested. */
export const initialTransactionFilters = (
    params: URLSearchParams,
): TransactionFilterState => {
    const parsed = transactionFilters.safeParse(transactionQueryInput(params));
    const initial = parsed.success ? parsed.data : transactionFilters.parse({});
    const preset = datePresets.find(
        (preset) => preset.id === params.get("range"),
    )?.id;
    const range =
        params.has("from") || params.has("to") || params.get("range") === "all"
            ? { from: initial.from, to: initial.to }
            : presetRange(preset ?? "30d");

    return {
        ...initial,
        ...range,
        ...(preset ? { preset } : {}),
        account: "",
        accounts: selectedAccounts(initial),
        categories: initial.categories ?? [],
    };
};

/** Persist the same filter selection used for the query, including an explicit all-history range. */
export const transactionFilterUrl = (
    filters: TransactionFilterState,
): string => {
    const query = transactionQueryParams(filters);
    if (filters.preset) query.set("range", filters.preset);
    else if (!filters.from && !filters.to) query.set("range", "all");

    return `/transactions?${query}`;
};
