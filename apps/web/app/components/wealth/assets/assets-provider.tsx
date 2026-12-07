"use client";

import {
    createContext,
    type ReactNode,
    useContext,
    useMemo,
    useState,
} from "react";
import { useWealth, type WealthCollectionQuery } from "@/lib/wealth/client";
import type { AssetKind } from "@/lib/wealth/types";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";

interface AssetsContextValue {
    kind: AssetKind;
    page: number;
    query: WealthCollectionQuery;
    setPage: (page: number) => void;
    missingRecord: boolean;
}

const AssetsContext = createContext<AssetsContextValue | null>(null);

/** One query owns the add action and the collection, including linked-record pagination. */
export const AssetsProvider = ({
    kind,
    children,
}: {
    kind: AssetKind;
    children: ReactNode;
}): React.JSX.Element => {
    const [page, setPage] = useState(1);
    const { data, error, isFetching, refetch } = useWealth(
        page,
        kind === "vehicle" ? "vehicles" : "portfolio",
    );
    const missingRecord = useLinkedRecord({
        prefix: kind,
        pagination: data?.pagination.assets,
        ready: !isFetching && !error,
        onPage: setPage,
    });

    // Publish changes to the fields the collection reads; the query wrapper itself is transient.
    const value = useMemo(
        () => ({
            query: { data, error, isFetching, refetch },
            kind,
            page,
            missingRecord,
            setPage,
        }),
        [data, error, isFetching, refetch, kind, page, missingRecord],
    );

    return (
        <AssetsContext.Provider value={value}>
            {children}
        </AssetsContext.Provider>
    );
};

/**
 * Reads the asset data and pagination shared by the page and its collection.
 *
 * @returns The current asset context.
 *
 * @throws If called outside the asset provider.
 */
export const useAssets = (): AssetsContextValue => {
    const context = useContext(AssetsContext);
    if (!context)
        throw new Error("Asset components must be used within AssetsProvider");

    return context;
};
