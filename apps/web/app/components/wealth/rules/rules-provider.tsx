"use client";

import { createContext, type ReactNode, useContext } from "react";

import { useTransactions } from "@/lib/transactions/client";

const RulesContext = createContext<ReturnType<typeof useTransactions> | null>(
    null,
);

/** Share one saved-transaction query between the page action and the rules table. */
export function RulesProvider({ children }: { children: ReactNode }) {
    const query = useTransactions();

    return (
        <RulesContext.Provider value={query}>{children}</RulesContext.Provider>
    );
}

export function useRules() {
    const query = useContext(RulesContext);
    if (!query)
        throw new Error("Rule components must be used within RulesProvider");

    return query;
}
