"use client";

import {
    type WealthPreferences,
    wealthPreferencesSchema,
} from "@repo/database/wealth/preferences-schema";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import { PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";

const queryKey = ["wealth", "preferences"] as const;

export function useWealthPreferences() {
    return useQuery({
        queryKey,
        queryFn: async ({ signal }) => {
            const response = await fetch("/api/wealth/preferences", {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Sign in again to view your preferences."
                        : "Your preferences could not be loaded. Try again shortly.",
                );

            return wealthPreferencesSchema.parse(await response.json());
        },
        staleTime: 30_000,
        retry: false,
    });
}

/** Refresh the forecast after saving so cached charts follow the account preference. */
export function useSaveWealthPreferences() {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return async (preferences: WealthPreferences) => {
        if (!csrfToken)
            throw new Error("Reload the page to refresh your session");
        const response = await fetch("/api/wealth/preferences", {
            method: "POST",
            cache: "no-store",
            headers: {
                "Content-Type": "application/json",
                [PORTAL_CSRF_HEADER]: csrfToken,
            },
            body: JSON.stringify(preferences),
        });
        if (!response.ok)
            throw new Error(
                "Your preferences could not be saved. Try again shortly.",
            );
        const saved = wealthPreferencesSchema.parse(await response.json());
        await cache.cancelQueries({ queryKey });
        cache.setQueryData(queryKey, saved);
        await cache.invalidateQueries({
            queryKey: ["wealth", "liability-performance"],
        });

        return saved;
    };
}
