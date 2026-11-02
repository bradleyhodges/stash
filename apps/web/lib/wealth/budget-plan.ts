"use client";

import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import type { BudgetItemsSaveResult } from "@repo/database/budget/editor-types";
import type { BudgetPlanCommand } from "@repo/database/budget/schemas";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import { useInstanceIdentity } from "@/app/context/instance-config";

/** Current local date is shared by Budget, Bills and Planning through a single query key. */
export function useBudgetPlan() {
    const { currency } = useInstanceIdentity();
    const now = new Date();
    const asOf = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    return useQuery<AllocationPlan, Error>({
        queryKey: ["budget-plan", asOf, currency],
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

            return response.json() as Promise<AllocationPlan>;
        },
        staleTime: 30_000,
        retry: false,
    });
}

export function useBudgetPlanCommand() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (command: BudgetPlanCommand) => {
        if (!csrfToken)
            throw new Error("Reload the page to refresh your session");
        const response = await fetch("/api/budget/plan", {
            method: "POST",
            cache: "no-store",
            headers: {
                "Content-Type": "application/json",
                "x-portal-csrf-token": csrfToken,
            },
            body: JSON.stringify(command),
        });
        const body = await response.json();
        if (!response.ok)
            throw new Error(body.error ?? "Unable to save your allocation");
        await cache.invalidateQueries({ queryKey: ["budget-plan"] });
        if (command.action === "items.save") {
            await Promise.all([
                cache.invalidateQueries({ queryKey: ["wealth"] }),
                cache.invalidateQueries({ queryKey: ["bill-matching"] }),
                ...(command.matchingRules?.length ||
                command.deletedBudgetIds?.length
                    ? [cache.invalidateQueries({ queryKey: ["transactions"] })]
                    : []),
            ]);
        }
        await cache.invalidateQueries({ queryKey: ["payees"] });

        return body as { success: true; id?: string } | BudgetItemsSaveResult;
    };
}
