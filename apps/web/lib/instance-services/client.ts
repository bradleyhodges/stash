"use client";

import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";

import { backupsSchema, proStatusSchema } from "./contracts";
import { ServiceRequestError, serviceError } from "./errors";

export const servicesQueryKey = ["instance-services"] as const;
export const backupsQueryKey = [...servicesQueryKey, "backups"] as const;
export const proQueryKey = [...servicesQueryKey, "pro"] as const;

/** Read only the public DTO; extra properties never enter the query cache. */
export async function serviceJson<T>(
    response: Response,
    schema: z.ZodType<T>,
): Promise<T> {
    if (!response.ok) return serviceError(response);
    const result = schema.safeParse(await response.json().catch(() => null));
    if (!result.success) throw new ServiceRequestError(502, "invalid_response");

    return result.data;
}
export function serviceHeaders(csrfToken: string | null | undefined) {
    return {
        "Content-Type": "application/json",
        "x-portal-csrf-token": csrfToken ?? "",
    };
}
export function useBackups(enabled = true) {
    return useQuery({
        queryKey: backupsQueryKey,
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
        staleTime: 5_000,
        refetchInterval: (query) => (query.state.error ? false : 30_000),
    });
}
export function usePro(enabled = true) {
    return useQuery({
        queryKey: proQueryKey,
        enabled,
        queryFn: async ({ signal }) =>
            serviceJson(
                await fetch("/_core/admin/pro", { signal, cache: "no-store" }),
                proStatusSchema,
            ),
        retry: false,
        staleTime: 5_000,
        refetchInterval: (query) => (query.state.error ? false : 30_000),
    });
}
