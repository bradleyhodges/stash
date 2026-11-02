"use client";

import { createContext, type ReactNode, useContext, useState } from "react";

import { useWealth } from "@/lib/wealth/client";
import type { AssetKind } from "@/lib/wealth/types";
import { useLinkedRecord } from "@/lib/wealth/use-linked-record";

interface AssetsContextValue {
    kind: AssetKind;
    page: number;
    query: ReturnType<typeof useWealth>;
    setPage: (page: number) => void;
    missingRecord: boolean;
}

const AssetsContext = createContext<AssetsContextValue | null>(null);

/** One query owns the add action and the collection, including linked-record pagination. */
export function AssetsProvider({
    kind,
    children,
}: {
    kind: AssetKind;
    children: ReactNode;
}) {
    const [page, setPage] = useState(1);
    const query = useWealth(
        page,
        kind === "vehicle" ? "vehicles" : "portfolio",
    );
    const missingRecord = useLinkedRecord({
        prefix: kind,
        pagination: query.data?.pagination.assets,
        ready: !query.isFetching && !query.error,
        onPage: setPage,
    });

    return (
        <AssetsContext.Provider
            value={{ kind, page, query, setPage, missingRecord }}
        >
            {children}
        </AssetsContext.Provider>
    );
}

export function useAssets() {
    const context = useContext(AssetsContext);
    if (!context)
        throw new Error("Asset components must be used within AssetsProvider");

    return context;
}
