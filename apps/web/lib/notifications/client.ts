"use client";

import type {
    AdminSettingsState,
    UserNotificationState,
} from "@repo/notifications/store";
import {
    type UseMutationResult,
    type UseQueryResult,
    useMutation,
    useQuery,
    useQueryClient,
} from "@tanstack/react-query";
import { useCsrf } from "@/app/context/csrf-provider";
import { postSettingsMutation } from "../auth/settings-credential-client";
import {
    SettingsRequestError,
    settingsAccessDenied,
    settingsResponse,
} from "./settings-response";

const NOTIFICATION_SETTINGS_URL = "/api/notifications";
const ADMIN_SETTINGS_URL = "/api/admin/settings";
const SETTINGS_STALE_TIME_MS = 30_000;
const DELIVERY_POLL_INTERVAL_MS = 15_000;

/** Reads notification settings and polls only while a delivery is active. */
export const useNotificationSettings =
    (): UseQueryResult<UserNotificationState> =>
        useQuery({
            queryKey: ["notifications"],
            queryFn: ({ signal }) =>
                read<UserNotificationState>(NOTIFICATION_SETTINGS_URL, signal),
            retry: false,
            staleTime: SETTINGS_STALE_TIME_MS,
            refetchInterval: (query) =>
                query.state.data?.history?.some(
                    (row) =>
                        row.status === "pending" || row.status === "sending",
                )
                    ? DELIVERY_POLL_INTERVAL_MS
                    : false,
        });

export const useApplicationSettings = (
    page: number,
): UseQueryResult<AdminSettingsState> =>
    useQuery({
        queryKey: ["application-settings", page],
        queryFn: ({ signal }) =>
            read<AdminSettingsState>(
                `${ADMIN_SETTINGS_URL}?page=${page}`,
                signal,
            ),
        retry: false,
        staleTime: SETTINGS_STALE_TIME_MS,
    });

/**
 * Submits a settings command under the selected access scope and refreshes dependent views.
 *
 * @param admin - Whether the command uses the administrator settings endpoint.
 *
 * @returns A mutation that clears protected cached settings when access is revoked.
 */
export const useSettingsMutation = (
    admin: boolean = false,
): UseMutationResult<void, Error, unknown> => {
    const { csrfToken } = useCsrf();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (command: unknown) => {
            await postSettingsMutation(
                admin ? ADMIN_SETTINGS_URL : NOTIFICATION_SETTINGS_URL,
                admin ? "admin-notification-settings" : "notification-settings",
                command,
                csrfToken,
                "Settings could not be saved",
            );
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["notifications"] }),
                queryClient.invalidateQueries({
                    queryKey: ["application-settings"],
                }),
            ]);
        },
        onError: async (error) => {
            if (!settingsAccessDenied(error)) return;

            // A revoked session loses both views, while a forbidden role only loses the requested view
            const keys =
                error instanceof SettingsRequestError && error.status === 401
                    ? ["notifications", "application-settings"]
                    : [admin ? "application-settings" : "notifications"];

            // Reset inactive pages as well so failed rechecks cannot restore earlier settings
            await Promise.all(
                keys.map((key) =>
                    queryClient.resetQueries({ queryKey: [key] }),
                ),
            );
        },
    });
};

const read = async <T>(url: string, signal: AbortSignal): Promise<T> => {
    const response = await fetch(url, { signal, cache: "no-store" });

    return settingsResponse<T>(response, "Settings could not be loaded");
};
