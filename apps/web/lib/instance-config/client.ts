"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import type { InstanceConfigPatch } from "@repo/database/instance-config/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCsrf } from "@/app/context/csrf-provider";
import {
    settingsAccessDenied,
    settingsResponse,
} from "../notifications/settings-response";

const queryKey = ["instance-config"] as const;

export function useInstanceVersion(enabled: boolean) {
    return useQuery({
        queryKey: ["instance-version", enabled],
        queryFn: async ({ signal }) =>
            settingsResponse<import("./version").VersionStatus>(
                await fetch("/api/admin/instance-config/version", {
                    signal,
                    cache: "no-store",
                }),
                "Version information could not be loaded",
            ),
        staleTime: 30 * 60_000,
        retry: false,
    });
}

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
        onSuccess: async (state) => {
            await client.cancelQueries({ queryKey });
            client.setQueryData(queryKey, state);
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
