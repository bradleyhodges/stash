"use client";

import type { JSX } from "react";
import { createContext, type ReactNode, useContext } from "react";
import { useTransactions } from "@/lib/transactions/client";

const RulesContext = createContext<ReturnType<typeof useTransactions> | null>(
    null,
);

/** Share one saved-transaction query between the page action and the rules table. */
export const RulesProvider = ({
    children,
}: {
    children: ReactNode;
}): JSX.Element => {
    const query = useTransactions();

    return (
        <RulesContext.Provider value={query}>{children}</RulesContext.Provider>
    );
};

/**
 * Reuses the transaction query that supplies the rules collection.
 *
 * @returns The active query for the rules workspace.
 *
 * @throws If called outside the rules provider.
 */
export const useRules = (): ReturnType<typeof useTransactions> => {
    const query = useContext(RulesContext);
    if (!query)
        throw new Error("Rule components must be used within RulesProvider");

    return query;
};
