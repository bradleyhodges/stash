"use client";

import type { JobCommand } from "@repo/database/jobs/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCsrf } from "@/app/context/csrf-provider";

import { settingsResponse } from "../notifications/settings-response";
import { activeRun, type JobsPage } from "./model";

export const jobsQueryKey = ["application-jobs"] as const;

/** Fetch 25 history records; only the latest page follows live job progress. */
export function useJobs(cursor: string | null, enabled = true, jobId?: string) {
    return useQuery({
        queryKey: [...jobsQueryKey, cursor, ...(jobId ? [jobId] : [])],
        enabled,
        queryFn: async ({ signal }) => {
            const params = new URLSearchParams({ limit: "25" });
            if (cursor) params.set("cursor", cursor);
            if (jobId) params.set("jobId", jobId);

            return settingsResponse<JobsPage>(
                await fetch(`/_core/admin/jobs?${params}`, {
                    signal,
                    cache: "no-store",
                }),
                "Jobs could not be loaded.",
            );
        },
        retry: false,
        staleTime: 5_000,
        refetchInterval: cursor
            ? false
            : (query) =>
                  query.state.error
                      ? false
                      : query.state.data?.runs.some(activeRun)
                        ? 2_500
                        : 30_000,
    });
}

/** Commands are persisted by core; the browser never calls a job runner. */
export function useJobCommand() {
    const { csrfToken } = useCsrf();
    const client = useQueryClient();

    return useMutation({
        mutationFn: async (command: JobCommand) =>
            settingsResponse<{ runId?: string }>(
                await fetch("/_core/admin/jobs/commands", {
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
                client.invalidateQueries({ queryKey: jobsQueryKey }),
                client.invalidateQueries({
                    queryKey: ["application-settings"],
                }),
            ]);
        },
    });
}
