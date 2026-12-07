"use client";

import {
    type PropertySearchResponse,
    propertySearchResponseSchema,
} from "@repo/shared/wealth/property-valuations";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

/** Debounce paid lookups and cancel the previous query as soon as the address changes. */
export const usePropertySearch = (
    query: string,
    enabled: boolean,
): SearchState => {
    const trimmed = query.trim();
    const searchable = enabled && trimmed.length >= 3 && trimmed.length <= 160;
    // Returning to the same text still starts a new debounce window.
    const request = useMemo(
        () => (searchable ? { query: trimmed } : null),
        [searchable, trimmed],
    );
    const [settled, setSettled] = useState<typeof request>(null);

    useEffect(() => {
        if (!request) return;
        const timer = window.setTimeout(() => setSettled(request), 300);
        return () => window.clearTimeout(timer);
    }, [request]);

    // Use the current input as the query key so a pending prior result cannot replace it.
    const ready = request !== null && request === settled;
    const search = useQuery({
        queryKey: ["property-suggestions", request?.query ?? null],
        queryFn: request
            ? ({ signal }) => fetchPropertySuggestions(request.query, signal)
            : skipToken,
        enabled: ready,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        networkMode: "always",
        gcTime: 0,
    });

    if (!ready) return { query: trimmed, status: "idle", suggestions: [] };
    if (search.isFetching || search.isPending)
        return { query: trimmed, status: "loading", suggestions: [] };
    if (search.isError)
        return { query: trimmed, status: "error", suggestions: [] };
    return { query: trimmed, status: "ready", suggestions: search.data };
};

type SearchState = {
    query: string;
    status: "idle" | "loading" | "ready" | "error";
    suggestions: PropertySearchResponse["suggestions"];
};

/** Validate the address suggestions before putting them in the query result. */
const fetchPropertySuggestions = async (
    query: string,
    signal: AbortSignal,
): Promise<PropertySearchResponse["suggestions"]> => {
    const response = await fetch(
        `/_core/properties/search?query=${encodeURIComponent(query)}`,
        {
            cache: "no-store",
            signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        },
    );
    if (!response.ok) throw new Error("Property search unavailable");
    return propertySearchResponseSchema.parse(await response.json())
        .suggestions;
};
