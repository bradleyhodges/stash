import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { settingsResponse } from "@/lib/notifications/settings-response";

import type { VersionStatus } from "../../../lib/instance-config/version";

const updateQueryFn = async ({ signal }: { signal: AbortSignal }) =>
    settingsResponse<
        import("../../../lib/instance-config/version").VersionStatus
    >(
        await fetch("/api/admin/instance-config/version", {
            signal,
            cache: "no-store",
        }),
        "Version information could not be loaded",
    );

/**
 * Hook to fetch current version info and update status
 * Polls every 6 hours to match server-side check frequency
 */
export const useVersion = () => {
    return useQuery<VersionStatus>({
        queryKey: ["instance-version"],
        queryFn: updateQueryFn,
        // Refresh every 6 hours (matches server check interval)
        staleTime: 1000 * 60 * 60 * 6,
        // Refetch in background when window refocuses
        refetchOnWindowFocus: true,
        // Keep retrying - version endpoint should always be available
        retry: 3,
    });
};

/**
 * Hook to force a version check (admin only)
 */
export function useForceVersionCheck() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: updateQueryFn,
        onSuccess: () => {
            // Invalidate version query to refetch after check completes
            // Small delay to allow the server to process the check
            setTimeout(() => {
                void queryClient.invalidateQueries({ queryKey: ["version"] });
            }, 2000);
        },
    });
}
