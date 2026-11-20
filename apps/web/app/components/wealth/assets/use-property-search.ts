"use client";

import {
    type PropertySearchResponse,
    propertySearchResponseSchema,
} from "@repo/shared/wealth/property-valuations";
import { useEffect, useState } from "react";

type SearchState = {
    query: string;
    status: "idle" | "loading" | "ready" | "error";
    suggestions: PropertySearchResponse["suggestions"];
};

/** Debounce paid address lookups and discard replies from superseded or cancelled searches. */
export const usePropertySearch = (
    query: string,
    enabled: boolean,
): SearchState => {
    const trimmed = query.trim();
    const searchable = enabled && trimmed.length >= 3 && trimmed.length <= 160;
    const [state, setState] = useState<SearchState>({
        query: "",
        status: "idle",
        suggestions: [],
    });

    useEffect(() => {
        if (!searchable) return;
        const controller = new AbortController();
        let active = true;

        // Do not start a network request until the user has paused typing.
        const timer = window.setTimeout(async () => {
            setState({ query: trimmed, status: "loading", suggestions: [] });
            try {
                const response = await fetch(
                    `/_core/properties/search?query=${encodeURIComponent(trimmed)}`,
                    {
                        cache: "no-store",
                        signal: AbortSignal.any([
                            controller.signal,
                            AbortSignal.timeout(10_000),
                        ]),
                    },
                );
                if (!response.ok)
                    throw new Error("Property search unavailable");
                const result = propertySearchResponseSchema.parse(
                    await response.json(),
                );
                if (active)
                    setState({
                        query: trimmed,
                        status: "ready",
                        suggestions: result.suggestions,
                    });
            } catch {
                if (active)
                    setState({
                        query: trimmed,
                        status: "error",
                        suggestions: [],
                    });
            }
        }, 300);

        return () => {
            active = false;
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [searchable, trimmed]);

    // Never display results for an address that is no longer in the input.
    if (!searchable || state.query !== trimmed)
        return { query: trimmed, status: "idle", suggestions: [] };

    return state;
};
