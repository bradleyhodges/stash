"use client";

import type { JSX } from "react";
import { createContext, type ReactNode, useContext } from "react";
import { useWealth } from "@/lib/wealth/client";

const OverviewContext = createContext<ReturnType<typeof useWealth> | null>(
    null,
);

/** Share the latest saved wealth data with the snapshot action and dashboard content. */
export const OverviewProvider = ({
    children,
}: {
    children: ReactNode;
}): JSX.Element => {
    const query = useWealth(1, "overview");

    return (
        <OverviewContext.Provider value={query}>
            {children}
        </OverviewContext.Provider>
    );
};

/**
 * Reuses the wealth data query started by the overview provider.
 *
 * @returns The overview query with its cached data and refresh state.
 *
 * @throws If called outside the overview provider.
 */
export const useOverview = (): ReturnType<typeof useWealth> => {
    const query = useContext(OverviewContext);
    if (!query)
        throw new Error(
            "Overview components must be used within OverviewProvider",
        );

    return query;
};
