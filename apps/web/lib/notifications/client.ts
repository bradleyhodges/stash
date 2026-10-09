"use client";
import type {
    AdminSettingsState,
    UserNotificationState,
} from "@repo/notifications/store";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCsrf } from "@/app/context/csrf-provider";

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
    const response = await fetch(url, { signal, cache: "no-store" });
    const data = await response.json();
    if (!response.ok)
        throw new Error(data.error ?? "Settings could not be loaded");
    return data as T;
}
export function useNotificationSettings() {
    return useQuery({
        queryKey: ["notifications"],
        queryFn: ({ signal }) =>
            read<UserNotificationState>("/api/notifications", signal),
        retry: false,
        staleTime: 30000,
        refetchInterval: (query) =>
            query.state.data?.history?.some(
                (row) => row.status === "pending" || row.status === "sending",
            )
                ? 15000
                : false,
    });
}
export function useApplicationSettings(page: number) {
    return useQuery({
        queryKey: ["application-settings", page],
        queryFn: ({ signal }) =>
            read<AdminSettingsState>(
                `/api/admin/settings?page=${page}`,
                signal,
            ),
        retry: false,
        staleTime: 30000,
    });
}
export function useSettingsMutation(admin = false) {
    const { csrfToken } = useCsrf();
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (command: unknown) => {
            const response = await fetch(
                admin ? "/api/admin/settings" : "/api/notifications",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "x-portal-csrf-token": csrfToken ?? "",
                    },
                    body: JSON.stringify(command),
                },
            );
            const data = await response.json();
            if (!response.ok)
                throw new Error(data.error ?? "Settings could not be saved");
        },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["notifications"] }),
                queryClient.invalidateQueries({
                    queryKey: ["application-settings"],
                }),
            ]);
        },
    });
}
