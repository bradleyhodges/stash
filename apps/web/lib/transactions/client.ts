"use client";

import type {
    CashFlow,
    CashFlowFilters,
} from "@repo/database/transactions/cash-flow";
import {
    type TransactionSelection,
    transactionQueryParams,
} from "@repo/database/transactions/filters";
import {
    type UseQueryOptions,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import { useInstanceIdentity } from "@/app/context/instance-config";

import { cashFlowFilters } from "./schemas";
import type {
    SuggestionState,
    TransactionCommand,
    TransactionState,
} from "./types";

async function load<T>(url: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(url, { signal, cache: "no-store" });
    const body = await response.json();
    if (!response.ok)
        throw new Error(body.error || "Unable to load transactions");

    return body as T;
}
export function useTransactions(
    filters: TransactionSelection & { page?: number; limit?: number } = {},
    options?: UseQueryOptions<TransactionState>,
) {
    const params = transactionQueryParams(filters);

    return useQuery<TransactionState>({
        queryKey: ["transactions", params.toString()],
        queryFn: ({ signal }) =>
            load<TransactionState>(`/api/transactions?${params}`, signal),
        staleTime: 30_000,
        placeholderData: (previous) => previous,
        retry: false,
        ...options,
    });
}
export function useSuggestions() {
    return useQuery({
        queryKey: ["recurring"],
        queryFn: ({ signal }) =>
            load<SuggestionState>("/api/transactions?view=suggestions", signal),
        staleTime: 120_000,
        retry: false,
    });
}
export function useCashFlow(filters: CashFlowFilters) {
    const { currency } = useInstanceIdentity();
    const params = transactionQueryParams(filters);

    return useQuery({
        queryKey: ["transactions", "insights", params.toString(), currency],
        queryFn: ({ signal }) =>
            load<CashFlow>(`/api/transactions/insights?${params}`, signal),
        enabled: cashFlowFilters.safeParse(filters).success,
        staleTime: 30_000,
        retry: false,
    });
}
export function useTransactionCommand() {
    const { csrfToken } = useCsrf();
    const query = useQueryClient();

    return async (command: TransactionCommand) => {
        const response = await fetch("/api/transactions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-portal-csrf-token": csrfToken ?? "",
            },
            body: JSON.stringify(command),
        });
        const body = await response.json();
        if (!response.ok)
            throw new Error(body.error || "Unable to save your changes");
        await Promise.all([
            query.invalidateQueries({ queryKey: ["budget-plan"] }),
            query.invalidateQueries({ queryKey: ["bill-matching"] }),
            query.invalidateQueries({ queryKey: ["payees"] }),
            query.invalidateQueries({ queryKey: ["transactions"] }),
            query.invalidateQueries({ queryKey: ["recurring"] }),
            query.invalidateQueries({ queryKey: ["income"] }),
            query.invalidateQueries({ queryKey: ["wealth"] }),
        ]);
    };
}
