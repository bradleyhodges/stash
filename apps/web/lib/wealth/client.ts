"use client";

import type { WealthReadScope } from "@repo/shared/wealth/scopes";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import { useInstanceIdentity } from "@/app/context/instance-config";

import type {
    WealthCommand,
    WealthError,
    WealthResult,
    WealthState,
} from "./types";

const QUERY_KEY = ["wealth"] as const;

/** Query fields shared by collection actions, tables and refresh notices. */
export type WealthCollectionQuery = Pick<
    ReturnType<typeof useWealth>,
    "data" | "error" | "isFetching" | "refetch"
>;

/** Currency, scope and page isolate totals and omitted histories in the cache. */
export function useWealth(page = 1, scope: WealthReadScope = "all") {
    const { currency } = useInstanceIdentity();

    return useQuery<WealthState, Error>({
        queryKey: [...QUERY_KEY, page, scope, currency],
        queryFn: async ({ signal }) => {
            const response = await fetch(
                `/api/wealth?page=${page}&limit=100&scope=${scope}`,
                {
                    signal,
                    cache: "no-store",
                },
            );
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Please sign in again to view your finances."
                        : "The service is unavailable. Your information has not been changed.",
                );

            return response.json() as Promise<WealthState>;
        },
        staleTime: 30_000,
        retry: false,
    });
}

/** Mutations never retry automatically; forms retain their idempotency key for explicit retries. */
export function useWealthCommand() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (command: WealthCommand): Promise<WealthResult> => {
        if (!csrfToken)
            throw new Error(
                "Your session needs to be refreshed. Reload the page and try again.",
            );
        const endpoint =
            (command.action === "asset.create" ||
                command.action === "asset.update") &&
            command.asset.kind === "property"
                ? "/_core/properties/command"
                : "/api/wealth";
        const response = await fetch(endpoint, {
            method: "POST",
            cache: "no-store",
            headers: {
                "Content-Type": "application/json",
                "x-portal-csrf-token": csrfToken,
            },
            body: JSON.stringify(command),
        });
        if (!response.ok) {
            const failure = (await response
                .json()
                .catch(() => null)) as WealthError | null;
            throw new Error(
                failure?.error ??
                    "Unable to save your changes. Please try again.",
            );
        }
        const result = (await response.json()) as WealthResult;
        await Promise.all([
            cache.invalidateQueries({ queryKey: QUERY_KEY }),
            cache.invalidateQueries({ queryKey: ["budget-plan"] }),
            cache.invalidateQueries({ queryKey: ["income"] }),
            ...(command.action === "account.nickname"
                ? ["transactions", "recurring", "bill-matching"].map((key) =>
                      cache.invalidateQueries({ queryKey: [key] }),
                  )
                : []),
        ]);

        return result;
    };
}
