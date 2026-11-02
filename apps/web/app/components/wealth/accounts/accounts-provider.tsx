"use client";

import { createContext, type ReactNode, useContext, useState } from "react";

import { useWealth } from "@/lib/wealth/client";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";

interface AccountsContextValue {
    query: ReturnType<typeof useWealth>;
    setPage: (page: number) => void;
    missingRecord: boolean;
}

const AccountsContext = createContext<AccountsContextValue | null>(null);

/** One query owns both the page actions and the paginated account collection. */
export function AccountsProvider({ children }: { children: ReactNode }) {
    const [page, setPage] = useState(1);
    const query = useWealth(page, "portfolio");
    const missingRecord = useLinkedRecord({
        prefix: "account",
        pagination: query.data?.pagination.accounts,
        ready: !query.isFetching && !query.error,
        onPage: setPage,
        highlightDurationMs: 500,
    });

    return (
        <AccountsContext.Provider value={{ query, setPage, missingRecord }}>
            {children}
        </AccountsContext.Provider>
    );
}

export function useAccounts() {
    const context = useContext(AccountsContext);
    if (!context)
        throw new Error(
            "Account components must be used within AccountsProvider",
        );

    return context;
}
