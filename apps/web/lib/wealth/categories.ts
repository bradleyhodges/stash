"use client";

import type {
    CategoryCommand,
    CategoryGroup,
} from "@repo/shared/transactions/categories";
import {
    type UseMutationResult,
    type UseQueryResult,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCsrf } from "@/app/context/csrf-provider";
import { PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";

const URL = "/api/wealth/categories";
const QUERY_KEY = ["categories"] as const;

/** Refreshes the owner's groups whenever the panel opens after a bank import. */
export const useCategories = (): UseQueryResult<CategoryGroup[]> =>
    useQuery({
        queryKey: QUERY_KEY,
        queryFn: async ({ signal }): Promise<CategoryGroup[]> => {
            const response = await fetch(URL, { cache: "no-store", signal });
            if (!response.ok)
                throw new Error("Categories could not be loaded. Try again.");

            return response.json();
        },
        retry: false,
    });

/** Saves a single change and refreshes every financial view that consumes category names. */
export const useCategoryCommand = (): UseMutationResult<
    CategoryGroup[],
    Error,
    CategoryCommand
> => {
    const cache = useQueryClient();
    const router = useRouter();
    const { csrfToken } = useCsrf();

    return useMutation({
        mutationFn: async (
            command: CategoryCommand,
        ): Promise<CategoryGroup[]> => {
            if (!csrfToken)
                throw new Error("Reload the page to refresh your session.");

            const response = await fetch(URL, {
                method: "POST",
                cache: "no-store",
                headers: {
                    "Content-Type": "application/json",
                    [PORTAL_CSRF_HEADER]: csrfToken,
                },
                body: JSON.stringify(command),
            });
            const body = await response.json();
            if (!response.ok)
                throw new Error(body.error ?? "The change could not be saved.");

            return body;
        },
        onSuccess: async (groups) => {
            // Cancel stale reads before publishing the ordering returned by this write
            await cache.cancelQueries({ queryKey: QUERY_KEY });
            cache.setQueryData(QUERY_KEY, groups);
            await Promise.all(
                [
                    "budget-plan",
                    "bill-matching",
                    "payees",
                    "transactions",
                    "recurring",
                    "income",
                    "wealth",
                ].map((key) => cache.invalidateQueries({ queryKey: [key] })),
            );

            // The budget's rendered icons come from server components
            router.refresh();
        },
    });
};
