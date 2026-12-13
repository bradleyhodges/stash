"use client";

import {
    billRuleInput,
    transactionIdentityInput,
} from "@repo/database/budget-matching/inputs";
import { transactionQueryParams } from "@repo/database/transactions/filters";
import type { BillMatchingCommand } from "@repo/shared/budget-matching/schemas";
import type {
    BillMatchingAccount,
    BillMatchingRule,
    BillMatchingSuggestion,
    TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import {
    useInfiniteQuery,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import type { Transaction, TransactionState } from "@/lib/transactions/types";

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(url, { signal, cache: "no-store" });
    const body = await response.json();
    if (!response.ok)
        throw new Error(
            body.error ?? "Unable to load bill matching. Try again.",
        );

    return body as T;
}

export function useBillMatchingRules(enabled = true) {
    return useQuery({
        queryKey: ["bill-matching"],
        queryFn: ({ signal }) =>
            read<{
                rules: BillMatchingRule[];
                accounts?: BillMatchingAccount[];
                sourceIssues?: Record<string, string>;
            }>("/api/budget/matching", signal),
        enabled,
        staleTime: 30_000,
        retry: false,
    });
}

export function useBillTransactions(search: string, enabled: boolean) {
    return useInfiniteQuery({
        queryKey: ["transactions", "bill-picker", search],
        initialPageParam: 1,
        queryFn: ({ pageParam, signal }) =>
            read<TransactionState>(
                `/api/transactions?${transactionQueryParams({ search, direction: "expense", page: pageParam, limit: 50 })}`,
                signal,
            ),
        getNextPageParam: (page) =>
            page.page * page.limit < page.total ? page.page + 1 : undefined,
        enabled,
        staleTime: 30_000,
        retry: false,
    });
}

/** Resolves saved examples directly, independent of transaction search pagination. */
export function useSelectedBillPayments(
    identities: TransactionIdentity[],
    enabled: boolean,
) {
    const { csrfToken } = useCsrf();
    const transactionIds = identities.map(transactionIdentityInput);

    return useQuery({
        queryKey: ["transactions", "bill-selections", transactionIds],
        queryFn: async ({ signal }) => {
            const result = await requestBillMatching(
                { action: "payments.read", transactionIds },
                csrfToken,
                signal,
            );
            if (!("transactions" in result))
                throw new Error(
                    "Selected payments could not be loaded. Try again.",
                );

            return result.transactions;
        },
        enabled: enabled && transactionIds.length > 0,
        staleTime: 0,
        retry: false,
    });
}

async function requestBillMatching(
    command: BillMatchingCommand,
    csrfToken: string | null,
    signal?: AbortSignal,
): Promise<
    | BillMatchingSuggestion
    | { success: true; id: string }
    | { transactions: Transaction[] }
> {
    if (!csrfToken) throw new Error("Reload the page to refresh your session.");
    const response = await fetch("/api/budget/matching", {
        method: "POST",
        cache: "no-store",
        signal,
        headers: {
            "Content-Type": "application/json",
            "x-portal-csrf-token": csrfToken,
        },
        body: JSON.stringify(
            command.action === "rule.save"
                ? { ...command, rule: billRuleInput(command.rule) }
                : command.action === "suggest" ||
                    command.action === "payments.read"
                  ? {
                        ...command,
                        transactionIds: command.transactionIds.map(
                            transactionIdentityInput,
                        ),
                    }
                  : command,
        ),
    });
    const body = await response.json();
    if (!response.ok)
        throw new Error(
            body.error ??
                (command.action === "payments.read"
                    ? "Selected payments could not be loaded. Try again."
                    : "The matching rule could not be saved."),
        );

    return body;
}

export function useBillMatchingCommand() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (command: BillMatchingCommand) => {
        const result = await requestBillMatching(command, csrfToken);
        if (command.action === "rule.save" || command.action === "rule.delete")
            await Promise.all([
                cache.invalidateQueries({ queryKey: ["bill-matching"] }),
                cache.invalidateQueries({ queryKey: ["budget-plan"] }),
                cache.invalidateQueries({ queryKey: ["transactions"] }),
            ]);

        return result;
    };
}
