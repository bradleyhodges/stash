"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import { Button } from "@repo/design-system/components/button";
import { type ReactElement, useState } from "react";
import { useInstanceConfig } from "@/lib/instance-config/client";
import { useUrlTab } from "@/lib/navigation/use-url-tab";
import { useApplicationSettings } from "@/lib/notifications/client";
import { settingsAccessDenied } from "@/lib/notifications/settings-response";
import { FieldsSample } from "../../loading/fields";
import { RefreshNotice } from "../../wealth/shared/load-state";
import { WorkspaceContainer } from "../../wealth/shared/workspace-container";
import { SettingsLoading } from "../shared/settings-loading";
import type { ApplicationSections } from "./sections";
import { APPLICATION_TABS, SettingsForm } from "./tabs";

/**
 * Resolves the active settings tab from the URL and loads the two sources required by the
 * form.
 *
 * @param props - The fields grouped by settings section.
 */
export const ApplicationContent = ({
    sections,
}: {
    sections: ApplicationSections;
}): ReactElement => {
    const [page, setPage] = useState(1);
    const [tab, setTab] = useUrlTab({
        values: APPLICATION_TABS.map(({ value }) => value),
        defaultValue: "general",
        queryKey: "tab",
    });
    const query = useApplicationSettings(page);
    const config = useInstanceConfig();

    /** Retries the settings and instance configuration reads together. */
    const retry = (): void => {
        void query.refetch();
        void config.refetch();
    };

    if (query.isPending || config.isPending)
        return (
            <WorkspaceContainer className="pt-0!">
                <SettingsLoading
                    label="Loading application settings…"
                    tabs={APPLICATION_TABS.map(({ label }) => label)}
                >
                    <FieldsSample
                        labels={[
                            "Application name",
                            "Application URL",
                            "Date format",
                            "Time format",
                        ]}
                    />
                </SettingsLoading>
            </WorkspaceContainer>
        );

    // Discard access to cached administrator data if either endpoint revokes access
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
                    onClick={retry}
                >
                    Try again
                </Button>
            </div>
        );

    /**
     * Refreshes the configuration for a draft that needs the latest revision.
     *
     * @returns The saved instance configuration.
     *
     * @throws If the request fails or returns no configuration.
     */
    const reloadConfig = async (): Promise<InstanceConfigState> => {
        const result = await config.refetch();
        if (result.error) throw result.error;
        if (!result.data) throw new Error("Settings could not be loaded");

        return result.data;
    };

    return (
        <>
            <RefreshNotice
                error={query.error ?? config.error}
                isFetching={query.isFetching || config.isFetching}
                retry={retry}
            />

            <SettingsForm
                state={query.data}
                config={config.data}
                reloadConfig={reloadConfig}
                page={page}
                setPage={setPage}
                tab={tab}
                setTab={setTab}
                sections={sections}
            />
        </>
    );
};
