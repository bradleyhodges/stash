"use client";

import type { WhatsNewState } from "@repo/shared/release-notes";
import {
    type UseMutationResult,
    type UseQueryResult,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useCsrf } from "@/app/context/csrf-provider";
import { settingsResponse } from "@/lib/notifications/settings-response";

export const WHATS_NEW_KEY = ["whats-new"] as const;

/**
 * Reads the release-note status without refetching on focus.
 *
 * @returns The release-note state for the current session.
 */
export const useWhatsNew = (): UseQueryResult<WhatsNewState> =>
    useQuery<WhatsNewState>({
        queryKey: WHATS_NEW_KEY,
        queryFn: async ({ signal }) =>
            settingsResponse<WhatsNewState>(
                await fetch("/api/whats-new", { signal, cache: "no-store" }),
                "Release notes state could not be loaded",
            ),
        staleTime: Infinity,
        refetchOnWindowFocus: false,
    });

/**
 * Saves the dismissal and publishes the confirmed result to release-note consumers.
 *
 * @returns The mutation that dismisses the active release notes.
 */
export const useDismissWhatsNew = (): UseMutationResult<WhatsNewState> => {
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
            // Cancel the old read so it cannot replace the confirmed dismissal
            await queryClient.cancelQueries({ queryKey: WHATS_NEW_KEY });
            queryClient.setQueryData(WHATS_NEW_KEY, state);
        },
    });
};
