"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { useState } from "react";

import { useInstanceConfig } from "@/lib/instance-config/client";
import { useUrlTab } from "@/lib/navigation/use-url-tab";
import { useApplicationSettings } from "@/lib/notifications/client";
import { settingsAccessDenied } from "@/lib/notifications/settings-response";

import { RefreshNotice } from "../../wealth/shared/load-state";
import type { ApplicationSections } from "./sections";
import { SettingsForm } from "./settings-form";

export function ApplicationContent({
    sections,
}: {
    sections: ApplicationSections;
}) {
    const [page, setPage] = useState(1);
    const [tab, setTab] = useUrlTab({
        values: [
            "general",
            "integrations",
            "network",
            "providers",
            "jobs",
            "backups",
            "pro",
            "users",
            "activity",
            "logs",
            "about",
        ],
        defaultValue: "general",
        queryKey: "tab",
    });
    const query = useApplicationSettings(page);
    const config = useInstanceConfig();

    if (query.isPending || config.isPending)
        return (
            <div className="flex size-full items-center justify-center">
                <p role="status" className="flex flex-col items-center gap-3">
                    <Spinner className="size-8 text-gray-500" weight={2} />
                    <span className="text-base font-medium text-gray-500">
                        Loading application settings…
                    </span>
                </p>
            </div>
        );

    if (
        !query.data ||
        !config.data ||
        settingsAccessDenied(query.error) ||
        settingsAccessDenied(config.error)
    )
        return (
            <div role="alert">
                <p>
                    {query.error?.message ??
                        config.error?.message ??
                        "Settings could not be loaded"}
                </p>
                <Button
                    disabled={query.isFetching || config.isFetching}
                    variant="secondary"
                    onClick={() => {
                        void query.refetch();
                        void config.refetch();
                    }}
                >
                    Try again
                </Button>
            </div>
        );

    return (
        <>
            <RefreshNotice
                error={query.error ?? config.error}
                isFetching={query.isFetching || config.isFetching}
                retry={() => {
                    void query.refetch();
                    void config.refetch();
                }}
            />

            <SettingsForm
                state={query.data}
                config={config.data}
                reloadConfig={async () => {
                    const result = await config.refetch();
                    if (result.error) throw result.error;
                    if (!result.data)
                        throw new Error("Settings could not be loaded");

                    return result.data;
                }}
                page={page}
                setPage={setPage}
                tab={tab}
                setTab={setTab}
                sections={sections}
            />
        </>
    );
}
