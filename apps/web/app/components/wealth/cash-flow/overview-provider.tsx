"use client";

import {
    addFlowDays,
    currentFlowMonth,
} from "@repo/database/transactions/cash-flow";
import { createContext, type ReactNode, useContext, useState } from "react";

import { useCashFlow } from "@/lib/transactions/client";

interface OverviewFlowContext {
    period: string;
    setPeriod: (period: string) => void;
    dates: { from: string; to: string };
    query: ReturnType<typeof useCashFlow>;
}

const OverviewFlow = createContext<OverviewFlowContext | null>(null);

/** Keep period selection and the chart body on the same query beneath the server section. */
export function OverviewFlowProvider({ children }: { children: ReactNode }) {
    const [period, setPeriod] = useState("month");
    const current = currentFlowMonth();
    const lastEnd = addFlowDays(current.from, -1);
    const dates =
        period === "last"
            ? { from: `${lastEnd.slice(0, 7)}-01`, to: lastEnd }
            : period === "90d"
              ? { from: addFlowDays(current.to, -89), to: current.to }
              : current;
    const query = useCashFlow({ ...dates, account: "", search: "" });

    return (
        <OverviewFlow.Provider value={{ period, setPeriod, dates, query }}>
            {children}
        </OverviewFlow.Provider>
    );
}

export function useOverviewFlow() {
    const context = useContext(OverviewFlow);
    if (!context)
        throw new Error(
            "Cash-flow components must be used within OverviewFlowProvider",
        );

    return context;
}
