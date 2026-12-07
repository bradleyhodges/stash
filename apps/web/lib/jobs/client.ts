"use client";

import type { JobCommand } from "@repo/shared/jobs/schema";
import {
    type UseMutationResult,
    type UseQueryResult,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useCsrf } from "@/app/context/csrf-provider";
import { settingsResponse } from "../notifications/settings-response";
import { activeRun, type JobsPage } from "./model";

export { JOBS_QUERY_KEY as jobsQueryKey };

const JOBS_QUERY_KEY = ["application-jobs"] as const;
const JOBS_ENDPOINT = "/_core/admin/jobs";
const JOBS_PAGE_SIZE = 25;
const JOBS_STALE_TIME_MS = 5_000;
const ACTIVE_POLL_INTERVAL_MS = 2_500;
const IDLE_POLL_INTERVAL_MS = 30_000;

/**
 * Reads one page of job history and polls for live progress on the latest page.
 *
 * @param cursor - The cursor for older history, or null for the latest page.
 * @param enabled - Whether the current view is allowed to load jobs.
 * @param jobId - An optional job whose runs should be returned.
 *
 * @returns The current history page and its request state.
 */
export const useJobs = (
    cursor: string | null,
    enabled: boolean = true,
    jobId?: string,
): UseQueryResult<JobsPage> =>
    useQuery({
        queryKey: [...JOBS_QUERY_KEY, cursor, ...(jobId ? [jobId] : [])],
        enabled,
        queryFn: async ({ signal }) => {
            const params = new URLSearchParams({
                limit: String(JOBS_PAGE_SIZE),
            });
            if (cursor) params.set("cursor", cursor);
            if (jobId) params.set("jobId", jobId);

            return settingsResponse<JobsPage>(
                await fetch(`${JOBS_ENDPOINT}?${params}`, {
                    signal,
                    cache: "no-store",
                }),
                "Jobs could not be loaded.",
            );
        },
        retry: false,
        staleTime: JOBS_STALE_TIME_MS,
        refetchInterval: cursor
            ? false
            : (query) =>
                  query.state.error
                      ? false
                      : query.state.data?.runs.some(activeRun)
                        ? ACTIVE_POLL_INTERVAL_MS
                        : IDLE_POLL_INTERVAL_MS,
    });

type JobCommandResult = { runId?: string };

/** Submits durable job commands to core and refreshes job and application settings caches. */
export const useJobCommand = (): UseMutationResult<
    JobCommandResult,
    Error,
    JobCommand
> => {
    const { csrfToken } = useCsrf();
    const client = useQueryClient();

    return useMutation({
        mutationFn: async (command: JobCommand) =>
            settingsResponse<JobCommandResult>(
                await fetch(`${JOBS_ENDPOINT}/commands`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-portal-csrf-token": csrfToken ?? "",
                    },
                    body: JSON.stringify(command),
                }),
                "The command could not be confirmed.",
            ),
        retry: false,
        onSuccess: async () => {
            await Promise.all([
                client.invalidateQueries({ queryKey: JOBS_QUERY_KEY }),
                client.invalidateQueries({
                    queryKey: ["application-settings"],
                }),
            ]);
        },
    });
};
