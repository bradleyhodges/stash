"use client";
import { createContext, type ReactNode, useContext, useState } from "react";

import { useWealth } from "@/lib/wealth/client";

interface LiabilitiesContextValue {
    query: ReturnType<typeof useWealth>;
    setPage: (page: number) => void;
}
const LiabilitiesContext = createContext<LiabilitiesContextValue | null>(null);

/** Shares the loaded account choices between the page action and the loan table. */
export function LiabilitiesProvider({ children }: { children: ReactNode }) {
    const [page, setPage] = useState(1);
    const query = useWealth(page, "portfolio");

    return (
        <LiabilitiesContext.Provider value={{ query, setPage }}>
            {children}
        </LiabilitiesContext.Provider>
    );
}
export function useLiabilities() {
    const context = useContext(LiabilitiesContext);
    if (!context)
        throw new Error(
            "Liability components must be used within LiabilitiesProvider",
        );

    return context;
}
