import {
    type UseMutationResult,
    type UseQueryResult,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import type { VersionStatus } from "@/lib/instance-config/version";
import { settingsResponse } from "@/lib/notifications/settings-response";

const VERSION_STALE_TIME_MS = 6 * 60 * 60 * 1_000;

const VERSION_INVALIDATION_DELAY_MS = 2_000;

/**
 * Reads the installed version and update status, using the server's six-hour freshness window.
 *
 * @returns The current version query and its request state.
 */
export const useVersion = (): UseQueryResult<VersionStatus> =>
    useQuery<VersionStatus>({
        queryKey: ["instance-version"],
        queryFn: updateQueryFn,
        staleTime: VERSION_STALE_TIME_MS,
        refetchOnWindowFocus: true,
        retry: 3,
    });

type VersionRequest = { signal: AbortSignal };

/**
 * Runs an administrator version check and schedules an invalidation for version consumers.
 *
 * @returns The mutation for callers supplying a cancellation signal.
 */
export const useForceVersionCheck = (): UseMutationResult<
    VersionStatus,
    Error,
    VersionRequest
> => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: updateQueryFn,
        onSuccess: () => {
            // Leave time for the server to process the check before notifying consumers
            setTimeout(() => {
                void queryClient.invalidateQueries({ queryKey: ["version"] });
            }, VERSION_INVALIDATION_DELAY_MS);
        },
    });
};

/**
 * Loads administrative version status while allowing the caller to cancel the request.
 *
 * @param request - The signal supplied by the query or mutation caller.
 *
 * @returns The status returned by the instance configuration endpoint.
 *
 * @throws If the request fails or the endpoint rejects access.
 */
const updateQueryFn = async ({
    signal,
}: VersionRequest): Promise<VersionStatus> =>
    settingsResponse<VersionStatus>(
        await fetch("/api/admin/instance-config/version", {
            signal,
            cache: "no-store",
        }),
        "Version information could not be loaded",
    );
