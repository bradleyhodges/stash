"use client";

import {
    type FinancialCalendarPreferences,
    financialCalendarSchema,
} from "@repo/shared/wealth/financial-calendar";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import { PORTAL_CSRF_HEADER } from "@/lib/auth/csrf-token";

const queryKey = ["wealth", "calendar-preferences"] as const;
const endpoint = "/api/wealth/calendar-preferences";

/** Shared account preferences keep settings and the overview on the same calendar. */
export const useCalendarPreferences = () =>
    useQuery({
        queryKey,
        queryFn: async ({ signal }) => {
            const response = await fetch(endpoint, {
                signal,
                cache: "no-store",
            });
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Sign in again to view your calendar."
                        : "Your calendar preferences could not be loaded. Try again shortly.",
                );

            return financialCalendarSchema.parse(await response.json());
        },
        staleTime: 30_000,
        retry: false,
    });

/** Publish confirmed settings to the shared cache; failed saves preserve the last saved calendar. */
export const useSaveCalendarPreferences = () => {
    const { csrfToken } = useCsrf();
    const cache = useQueryClient();

    return useMutation({
        mutationFn: async (preferences: FinancialCalendarPreferences) => {
            if (!csrfToken)
                throw new Error("Reload the page to refresh your session");

            const input = financialCalendarSchema.parse(preferences);
            const response = await fetch(endpoint, {
                method: "POST",
                cache: "no-store",
                headers: {
                    "Content-Type": "application/json",
                    [PORTAL_CSRF_HEADER]: csrfToken,
                },
                body: JSON.stringify(input),
            });
            if (!response.ok)
                throw new Error(
                    response.status === 401
                        ? "Sign in again to save your calendar."
                        : "Your calendar preferences could not be saved. Try again shortly.",
                );

            return financialCalendarSchema.parse(await response.json());
        },
        onSuccess: async (saved) => {
            // Prevent an older in-flight read from replacing the newly saved settings.
            await cache.cancelQueries({ queryKey });
            cache.setQueryData(queryKey, saved);
        },
    });
};
