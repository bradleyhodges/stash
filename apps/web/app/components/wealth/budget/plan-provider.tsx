"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { createContext, type ReactNode, useContext } from "react";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { LoadState } from "../shared/load-state";
import { Notice } from "../shared/notice";

const BudgetPlanContext = createContext<ReturnType<
    typeof useBudgetPlan
> | null>(null);

/** Own the page's plan subscription while server-composed slots remain children. */
export function BudgetPlanProvider({ children }: { children: ReactNode }) {
    const query = useBudgetPlan();
    return (
        <BudgetPlanContext.Provider value={query}>
            {children}
        </BudgetPlanContext.Provider>
    );
}

export function useBudgetPagePlan() {
    const query = useContext(BudgetPlanContext);
    if (!query)
        throw new Error("Budget content must be inside BudgetPlanProvider");
    return query;
}

export function BudgetPlanContent({ children }: { children: ReactNode }) {
    const query = useBudgetPagePlan();
    if (!query.data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );
    return (
        <>
            {query.error && (
                <Notice>
                    Your plan could not be refreshed. These are the last loaded
                    amounts.{" "}
                    <Button
                        variant="ghost"
                        onClick={() => void query.refetch()}
                    >
                        Try again
                    </Button>
                </Notice>
            )}
            {children}
        </>
    );
}
