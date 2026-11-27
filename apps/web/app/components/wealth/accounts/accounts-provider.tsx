"use client";

import {
    createContext,
    type ReactNode,
    useContext,
    useMemo,
    useState,
} from "react";

import { useWealth, type WealthCollectionQuery } from "@/lib/wealth/client";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";

interface AccountsContextValue {
    query: WealthCollectionQuery;
    setPage: (page: number) => void;
    missingRecord: boolean;
}

const AccountsContext = createContext<AccountsContextValue | null>(null);

/** One query owns both the page actions and the paginated account collection. */
export const AccountsProvider = ({
    children,
}: {
    children: ReactNode;
}): React.JSX.Element => {
    const [page, setPage] = useState(1);
    const { data, error, isFetching, refetch } = useWealth(page, "portfolio");
    const missingRecord = useLinkedRecord({
        prefix: "account",
        pagination: data?.pagination.accounts,
        ready: !isFetching && !error,
        onPage: setPage,
        highlightDurationMs: 500,
    });

    // Publish changes to the fields the collection reads; the query wrapper itself is transient.
    const value = useMemo(
        () => ({
            query: { data, error, isFetching, refetch },
            missingRecord,
            setPage,
        }),
        [data, error, isFetching, refetch, missingRecord],
    );

    return (
        <AccountsContext.Provider value={value}>
            {children}
        </AccountsContext.Provider>
    );
};

export function useAccounts() {
    const context = useContext(AccountsContext);
    if (!context)
        throw new Error(
            "Account components must be used within AccountsProvider",
        );

    return context;
}
