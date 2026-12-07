"use client";

import {
    createContext,
    type ReactNode,
    useContext,
    useMemo,
    useState,
} from "react";
import { useWealth, type WealthCollectionQuery } from "@/lib/wealth/client";

interface LiabilitiesContextValue {
    query: WealthCollectionQuery;
    setPage: (page: number) => void;
}

const LiabilitiesContext = createContext<LiabilitiesContextValue | null>(null);

/** Shares the loaded account choices between the page action and the loan table. */
export const LiabilitiesProvider = ({
    children,
}: {
    children: ReactNode;
}): React.JSX.Element => {
    const [page, setPage] = useState(1);
    const { data, error, isFetching, refetch } = useWealth(page, "portfolio");

    // Publish changes to the fields the collection reads; the query wrapper itself is transient.
    const value = useMemo(
        () => ({ query: { data, error, isFetching, refetch }, setPage }),
        [data, error, isFetching, refetch],
    );

    return (
        <LiabilitiesContext.Provider value={value}>
            {children}
        </LiabilitiesContext.Provider>
    );
};

/**
 * Reads the liabilities data and selection shared by the page.
 *
 * @returns The active liabilities context.
 *
 * @throws If called outside the liabilities provider.
 */
export const useLiabilities = (): LiabilitiesContextValue => {
    const context = useContext(LiabilitiesContext);
    if (!context)
        throw new Error(
            "Liability components must be used within LiabilitiesProvider",
        );

    return context;
};
