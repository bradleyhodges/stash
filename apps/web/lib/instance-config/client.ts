"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import type { InstanceConfigPatch } from "@repo/database/instance-config/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { useCsrf } from "@/app/context/csrf-provider";
import { useVersion } from "@/app/hooks/queries/useVersion";

import {
    settingsAccessDenied,
    settingsResponse,
} from "../notifications/settings-response";

const queryKey = ["instance-config"] as const;

export const useInstanceVersion = (_enabled: boolean) => useVersion();

export function useInstanceConfig() {
    return useQuery({
        queryKey,
        queryFn: async ({ signal }) =>
            settingsResponse<InstanceConfigState>(
                await fetch("/api/admin/instance-config", {
                    signal,
                    cache: "no-store",
                }),
                "Application settings could not be loaded",
            ),
        staleTime: 30_000,
        retry: false,
    });
}

/** Only changed settings are submitted; successful responses contain credential presence, never values. */
export function useInstanceConfigMutation() {
    const router = useRouter();
    const { csrfToken } = useCsrf();
    const client = useQueryClient();

    return useMutation({
        mutationFn: async (input: InstanceConfigPatch) =>
            settingsResponse<InstanceConfigState>(
                await fetch("/api/admin/instance-config", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-portal-csrf-token": csrfToken ?? "",
                    },
                    body: JSON.stringify(input),
                }),
                "Application settings could not be saved",
            ),
        onSuccess: async (state, input) => {
            await client.cancelQueries({ queryKey });
            client.setQueryData(queryKey, state);
            if (input.values?.currency !== undefined) {
                // Abort pre-change reads before refreshing the public currency context.
                const reports = [
                    ["wealth"],
                    ["budget-plan"],
                    ["transactions", "insights"],
                ] as const;
                await Promise.all(
                    reports.map((queryKey) =>
                        client.cancelQueries({ queryKey }),
                    ),
                );
                // Refetch only after the new currency key is mounted by the refreshed layout.
                await Promise.all(
                    reports.map((queryKey) =>
                        client.invalidateQueries({
                            queryKey,
                            refetchType: "none",
                        }),
                    ),
                );
            }
            router.refresh();
            await Promise.all([
                client.invalidateQueries({
                    queryKey: ["application-settings"],
                }),
                client.invalidateQueries({ queryKey: ["notifications"] }),
                client.invalidateQueries({ queryKey: ["instance-version"] }),
                client.invalidateQueries({ queryKey: ["payment-day"] }),
            ]);
        },
        onError: async (error) => {
            if (!settingsAccessDenied(error)) return;
            await Promise.all([
                client.cancelQueries({ queryKey }),
                client.cancelQueries({ queryKey: ["application-settings"] }),
            ]);
            await Promise.all([
                client.resetQueries({ queryKey }),
                client.resetQueries({ queryKey: ["application-settings"] }),
            ]);
        },
    });
}
