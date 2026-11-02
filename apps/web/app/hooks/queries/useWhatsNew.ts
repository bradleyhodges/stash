"use client";

import type { WhatsNewState } from "@repo/shared/release-notes";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";
import { settingsResponse } from "@/lib/notifications/settings-response";

export const WHATS_NEW_KEY = ["whats-new"] as const;

export function useWhatsNew() {
    return useQuery<WhatsNewState>({
        queryKey: WHATS_NEW_KEY,
        queryFn: async ({ signal }) =>
            settingsResponse<WhatsNewState>(
                await fetch("/api/whats-new", { signal, cache: "no-store" }),
                "Release notes state could not be loaded",
            ),
        staleTime: Infinity,
        refetchOnWindowFocus: false,
    });
}

export function useDismissWhatsNew() {
    const { csrfToken } = useCsrf();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async () =>
            settingsResponse<WhatsNewState>(
                await fetch("/api/whats-new", {
                    method: "POST",
                    headers: { "x-portal-csrf-token": csrfToken ?? "" },
                }),
                "Your dismissal could not be saved. Please try again",
            ),
        onSuccess: async (state) => {
            await queryClient.cancelQueries({ queryKey: WHATS_NEW_KEY });
            queryClient.setQueryData(WHATS_NEW_KEY, state);
        },
    });
}
