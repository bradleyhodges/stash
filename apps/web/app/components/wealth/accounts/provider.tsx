"use client";

import {
    createContext,
    type ReactElement,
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
}): ReactElement => {
    const [page, setPage] = useState(1);
    const { data, error, isFetching, refetch } = useWealth(page, "portfolio");

    // Follow links only after the collection is ready to reveal the requested record
    const missingRecord = useLinkedRecord({
        prefix: "account",
        pagination: data?.pagination.accounts,
        ready: !isFetching && !error,
        onPage: setPage,
        highlightDurationMs: 500,
    });

    // Publish only the query fields the collection reads while their identities are stable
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

/** Reads the current page and refresh controls shared by the account workspace. */
export const useAccounts = (): AccountsContextValue => {
    const context = useContext(AccountsContext);

    if (!context)
        throw new Error(
            "Account components must be used within AccountsProvider",
        );

    return context;
};
