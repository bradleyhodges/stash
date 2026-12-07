"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import type { InstanceConfigPatch } from "@repo/database/instance-config/schema";
import {
    type UseMutationResult,
    type UseQueryResult,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCsrf } from "@/app/context/csrf-provider";
import { useVersion } from "@/app/hooks/queries/use-version";
import { postSettingsMutation } from "../auth/settings-credential-client";
import {
    settingsAccessDenied,
    settingsResponse,
} from "../notifications/settings-response";

const CONFIG_QUERY_KEY = ["instance-config"] as const;
const CONFIG_ENDPOINT = "/api/admin/instance-config";
const CONFIG_STALE_TIME_MS = 30_000;

const CURRENCY_QUERY_KEYS = [
    ["wealth"],
    ["budget-plan"],
    ["transactions", "insights"],
] as const;

export const useInstanceVersion = (
    _enabled: boolean,
): ReturnType<typeof useVersion> => useVersion();

export const useInstanceConfig = (): UseQueryResult<InstanceConfigState> =>
    useQuery({
        queryKey: CONFIG_QUERY_KEY,
        queryFn: async ({ signal }) =>
            settingsResponse<InstanceConfigState>(
                await fetch(CONFIG_ENDPOINT, {
                    signal,
                    cache: "no-store",
                }),
                "Application settings could not be loaded",
            ),
        staleTime: CONFIG_STALE_TIME_MS,
        retry: false,
    });

/**
 * Saves a versioned instance patch and updates caches governed by that configuration.
 *
 * @returns The mutation used by the settings form, with revoked access clearing protected caches.
 */
export const useInstanceConfigMutation = (): UseMutationResult<
    InstanceConfigState,
    Error,
    InstanceConfigPatch
> => {
    const router = useRouter();
    const { csrfToken } = useCsrf();
    const client = useQueryClient();

    return useMutation({
        mutationFn: async (input: InstanceConfigPatch) =>
            postSettingsMutation<InstanceConfigState>(
                CONFIG_ENDPOINT,
                "instance-settings",
                input,
                csrfToken,
                "Application settings could not be saved",
            ),
        onSuccess: async (state, input) => {
            // Prevent an older settings read from replacing the confirmed patch
            await client.cancelQueries({ queryKey: CONFIG_QUERY_KEY });
            client.setQueryData(CONFIG_QUERY_KEY, state);

            if (input.values?.currency !== undefined) {
                // Cancel requests still using the previous currency before refreshing the public context
                await Promise.all(
                    CURRENCY_QUERY_KEYS.map((queryKey) =>
                        client.cancelQueries({ queryKey }),
                    ),
                );
                // Let the refreshed layout mount queries for the new currency before refetching
                await Promise.all(
                    CURRENCY_QUERY_KEYS.map((queryKey) =>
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
                client.cancelQueries({ queryKey: CONFIG_QUERY_KEY }),
                client.cancelQueries({ queryKey: ["application-settings"] }),
            ]);
            await Promise.all([
                client.resetQueries({ queryKey: CONFIG_QUERY_KEY }),
                client.resetQueries({ queryKey: ["application-settings"] }),
            ]);
        },
    });
};
