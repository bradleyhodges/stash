"use client";

import type {
    PayeeCommand,
    PayeeListInput,
} from "@repo/database/payees/schemas";
import type { PayeeList } from "@repo/database/payees/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useCsrf } from "@/app/context/csrf-provider";

export function usePayeeSearch(value: string) {
    const [search, setSearch] = useState(value);
    useEffect(() => {
        const timeout = setTimeout(() => setSearch(value), 200);

        return () => clearTimeout(timeout);
    }, [value]);

    return search;
}

export function usePayees(input: Partial<PayeeListInput> = {}, enabled = true) {
    const { search = "", status = "active", page = 1, limit = 50 } = input;

    return useQuery<PayeeList, Error>({
        queryKey: ["payees", search, status, page, limit],
        enabled,
        queryFn: async ({ signal }) => {
            const query = new URLSearchParams({
                search,
                status,
                page: String(page),
                limit: String(limit),
            });
            const response = await fetch(`/api/payees?${query}`, {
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
        staleTime: 30_000,
        retry: false,
    });
}

export function usePayeeCommand() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (command: PayeeCommand) => {
        if (!csrfToken)
            throw new Error("Reload the page to refresh your session");
        const response = await fetch("/api/payees", {
            method: "POST",
            cache: "no-store",
            headers: {
                "Content-Type": "application/json",
                "x-portal-csrf-token": csrfToken,
            },
            body: JSON.stringify(command),
        });
        const body = (await response.json()) as {
            success?: boolean;
            id?: string;
            error?: string;
        };
        if (!response.ok)
            throw new Error(
                body.error ?? "Your payee could not be saved. Try again.",
            );
        await Promise.all([
            cache.invalidateQueries({ queryKey: ["payees"] }),
            cache.invalidateQueries({ queryKey: ["budget-plan"] }),
        ]);

        return body;
    };
}
