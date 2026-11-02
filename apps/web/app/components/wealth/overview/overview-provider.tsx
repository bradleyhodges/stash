"use client";

import { createContext, type ReactNode, useContext } from "react";

import { useWealth } from "@/lib/wealth/client";

const OverviewContext = createContext<ReturnType<typeof useWealth> | null>(
    null,
);

/** Share the latest saved wealth data with the snapshot action and dashboard content. */
export function OverviewProvider({ children }: { children: ReactNode }) {
    const query = useWealth(1, "overview");

    return (
        <OverviewContext.Provider value={query}>
            {children}
        </OverviewContext.Provider>
    );
}

export function useOverview() {
    const query = useContext(OverviewContext);
    if (!query)
        throw new Error(
            "Overview components must be used within OverviewProvider",
        );

    return query;
}
