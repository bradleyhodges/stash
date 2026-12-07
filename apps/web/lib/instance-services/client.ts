"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import {
    type BackupsState,
    backupsSchema,
    type ProStatus,
    proStatusSchema,
} from "./contracts";
import { ServiceRequestError, serviceError } from "./errors";

export {
    BACKUPS_QUERY_KEY as backupsQueryKey,
    PRO_QUERY_KEY as proQueryKey,
    SERVICES_QUERY_KEY as servicesQueryKey,
};

const SERVICES_QUERY_KEY = ["instance-services"] as const;
const BACKUPS_QUERY_KEY = [...SERVICES_QUERY_KEY, "backups"] as const;
const PRO_QUERY_KEY = [...SERVICES_QUERY_KEY, "pro"] as const;
const SERVICES_STALE_TIME_MS = 5_000;
const SERVICES_POLL_INTERVAL_MS = 30_000;

/**
 * Parses the public response before any fields enter the service query cache.
 *
 * @param response - The response from core.
 * @param schema - The public response contract for that endpoint.
 *
 * @returns The validated data for the caller.
 *
 * @throws {ServiceRequestError} If the response fails or does not match the contract.
 */
export const serviceJson = async <T>(
    response: Response,
    schema: z.ZodType<T>,
): Promise<T> => {
    if (!response.ok) return serviceError(response);

    const result = schema.safeParse(await response.json().catch(() => null));
    if (!result.success) throw new ServiceRequestError(502, "invalid_response");

    return result.data;
};

export const serviceHeaders = (
    csrfToken: string | null | undefined,
): { "Content-Type": string; "x-portal-csrf-token": string } => ({
    "Content-Type": "application/json",
    "x-portal-csrf-token": csrfToken ?? "",
});

export const useBackups = (
    enabled: boolean = true,
): UseQueryResult<BackupsState> =>
    useQuery({
        queryKey: BACKUPS_QUERY_KEY,
        enabled,
        queryFn: async ({ signal }) =>
            serviceJson(
                await fetch("/_core/admin/backups", {
                    signal,
                    cache: "no-store",
                }),
                backupsSchema,
            ),
        retry: false,
        staleTime: SERVICES_STALE_TIME_MS,
        refetchInterval: (query) =>
            query.state.error ? false : SERVICES_POLL_INTERVAL_MS,
    });

export const usePro = (enabled: boolean = true): UseQueryResult<ProStatus> =>
    useQuery({
        queryKey: PRO_QUERY_KEY,
        enabled,
        queryFn: async ({ signal }) =>
            serviceJson(
                await fetch("/_core/admin/pro", { signal, cache: "no-store" }),
                proStatusSchema,
            ),
        retry: false,
        staleTime: SERVICES_STALE_TIME_MS,
        refetchInterval: (query) =>
            query.state.error ? false : SERVICES_POLL_INTERVAL_MS,
    });
