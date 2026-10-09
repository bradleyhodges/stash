"use client";
import type { BudgetPlan } from "@repo/database/budget/types";
import { useQuery } from "@tanstack/react-query";

/** Current local date is shared by Budget, Bills and Planning through a single query key. */
export function useBudgetPlan() {
    const now = new Date();
    const asOf = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return useQuery<BudgetPlan, Error>({
        queryKey: ["budget-plan", asOf],
        queryFn: async ({ signal }) => {
            const response = await fetch(`/api/budget/plan?asOf=${asOf}`, {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Sign in again to view your plan."
                        : "Your plan could not be loaded. Try again shortly.",
                );
            return response.json() as Promise<BudgetPlan>;
        },
        staleTime: 30_000,
        retry: false,
    });
}
