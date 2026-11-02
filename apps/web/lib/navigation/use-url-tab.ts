"use client";

import { useCallback, useState } from "react";

import { getLocation, useLocation, writeLocation } from "./location";

interface UrlTabOptions<T extends string> {
    values: readonly T[];
    defaultValue: T;
    queryKey?: string;
    recordPrefixes?: Partial<Record<T, string>>;
}

function readTab<T extends string>(
    location: string,
    { values, defaultValue, queryKey, recordPrefixes }: UrlTabOptions<T>,
): T {
    if (!location) return defaultValue;
    const url = new URL(location, "https://local.invalid");
    let hash = "";
    try {
        hash = decodeURIComponent(url.hash.slice(1));
    } catch {
        // Malformed fragments cannot identify a tab or a linked record.
    }
    const tab = values.find((value) => value === hash);
    if (tab) return tab;
    const recordTab = values.find((value) => {
        const prefix = recordPrefixes?.[value];

        return prefix && hash.startsWith(prefix) && hash.length > prefix.length;
    });
    if (recordTab) return recordTab;
    const query = queryKey ? url.searchParams.get(queryKey) : null;

    return values.find((value) => value === query) ?? defaultValue;
}

/** Keep allowlisted tab state in the hash, with optional legacy link support. */
export function useUrlTab<T extends string>(
    options: UrlTabOptions<T>,
): readonly [T, (value: string) => void] {
    const location = useLocation();
    const value = readTab(location, options);
    const setValue = (next: string) => {
        if (!options.values.some((allowed) => allowed === next)) return;
        const url = new URL(getLocation(), window.location.origin);
        url.hash = next;
        writeLocation(url.pathname + url.search + url.hash);
    };

    return [value, setValue];
}

/** Reset pagination before data hooks run when clicks or history change a tab. */
export function useTabPage(
    tab: string,
): readonly [number, (page: number) => void] {
    const [pagination, setPagination] = useState({ tab, page: 1 });
    const page = pagination.tab === tab ? pagination.page : 1;
    if (pagination.tab !== tab) setPagination({ tab, page: 1 });
    const setPage = useCallback(
        (next: number) => setPagination({ tab, page: next }),
        [tab],
    );

    return [page, setPage];
}
