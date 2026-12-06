"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type { InstanceEnvironment } from "@/lib/instance-config/environment";
import { settingsResponse } from "@/lib/notifications/settings-response";
import { FieldLayout } from "../../../wealth/forms/field-layout";

export const AboutVars = (): ReactElement => {
    const query = useQuery({
        queryKey: ["instance-environment"],
        queryFn: async ({ signal }) =>
            settingsResponse<InstanceEnvironment>(
                await fetch("/api/admin/instance-config/environment", {
                    signal,
                    cache: "no-store",
                }),
                "Server environment information is unavailable",
            ),
        retry: false,
    });
    const value = (directory: keyof InstanceEnvironment) =>
        query.isPending
            ? "Loading…"
            : query.error || !query.data
              ? "Unavailable"
              : query.data[directory];

    return (
        <>
            <FieldLayout
                orientation="horizontal"
                id="storage-directory"
                label="Storage directory"
            >
                <span className="w-full min-w-0 rounded-md bg-accent px-3 py-2 font-mono leading-none! font-medium break-all">
                    {value("storageDirectory")}
                </span>
            </FieldLayout>

            <FieldLayout
                orientation="horizontal"
                id="logs-directory"
                label="Logs directory"
            >
                <span className="min-w-0 rounded-md bg-accent px-3 py-2 font-mono leading-none! font-medium break-all">
                    {value("logsDirectory")}
                </span>
            </FieldLayout>
        </>
    );
};
