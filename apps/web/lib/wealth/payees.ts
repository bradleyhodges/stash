"use client";

import type { PayeeCommand, PayeeListInput } from "@repo/shared/payees/schemas";
import type { PayeeList } from "@repo/shared/payees/types";
import {
    type UseQueryResult,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useCsrf } from "@/app/context/csrf-provider";

const PAYEES_URL = "/api/payees";
const SEARCH_DELAY_MS = 200;
const PAYEE_LIST_STALE_MS = 30_000;

const PAYEES_QUERY_KEY = ["payees"] as const;

/** Debounces user input before requesting matching payees. */
export const usePayeeSearch = (value: string): string => {
    const [search, setSearch] = useState(value);
    useEffect(() => {
        const timeout = setTimeout(() => setSearch(value), SEARCH_DELAY_MS);

        return () => clearTimeout(timeout);
    }, [value]);

    return search;
};

/** Reads a private page of payees and leaves retry decisions to the caller. */
export const usePayees = (
    input: Partial<PayeeListInput> = {},
    enabled: boolean = true,
): UseQueryResult<PayeeList, Error> => {
    const { search = "", status = "active", page = 1, limit = 50 } = input;

    return useQuery<PayeeList, Error>({
        queryKey: [...PAYEES_QUERY_KEY, search, status, page, limit],
        enabled,
        queryFn: async ({ signal }) => {
            const query = new URLSearchParams({
                search,
                status,
                page: String(page),
                limit: String(limit),
            });
            const response = await fetch(`${PAYEES_URL}?${query}`, {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Sign in again to view your payees."
                        : "Payees could not be loaded. Try again shortly.",
                );

            return response.json() as Promise<PayeeList>;
        },
        staleTime: PAYEE_LIST_STALE_MS,
        retry: false,
    });
};

interface PayeeCommandResponse {
    success?: boolean;
    id?: string;
    error?: string;
}

type SendPayeeCommand = (
    command: PayeeCommand,
) => Promise<PayeeCommandResponse>;

/** Creates a mutation that refreshes payees and their budget references after a successful write. */
export const usePayeeCommand = (): SendPayeeCommand => {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (command: PayeeCommand): Promise<PayeeCommandResponse> => {
        if (!csrfToken)
            throw new Error("Reload the page to refresh your session");

        const response = await fetch(PAYEES_URL, {
            method: "POST",
            cache: "no-store",
            headers: {
                "Content-Type": "application/json",
                "x-portal-csrf-token": csrfToken,
            },
            body: JSON.stringify(command),
        });
        const body = (await response.json()) as PayeeCommandResponse;
        if (!response.ok)
            throw new Error(
                body.error ?? "Your payee could not be saved. Try again.",
            );
        // Refresh both caches because a rename or merge can change linked budget labels
        await Promise.all([
            cache.invalidateQueries({ queryKey: PAYEES_QUERY_KEY }),
            cache.invalidateQueries({ queryKey: ["budget-plan"] }),
        ]);

        return body;
    };
};
