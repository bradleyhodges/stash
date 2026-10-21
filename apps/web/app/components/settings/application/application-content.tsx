"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { useState } from "react";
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
        values: ["general", "providers", "users", "activity", "logs"],
        defaultValue: "general",
    });
    const query = useApplicationSettings(page);
    if (query.isPending)
        return <p role="status">Loading application settings…</p>;
    if (!query.data || settingsAccessDenied(query.error))
        return (
            <div role="alert">
                <p>{query.error?.message ?? "Settings could not be loaded"}</p>
                <Button
                    disabled={query.isFetching}
                    variant="secondary"
                    onClick={() => query.refetch()}
                >
                    Try again
                </Button>
            </div>
        );

    return (
        <>
            <RefreshNotice
                error={query.error}
                isFetching={query.isFetching}
                retry={() => void query.refetch()}
            />
            <SettingsForm
                key={`${query.data.version}-${page}`}
                state={query.data}
                page={page}
                setPage={setPage}
                tab={tab}
                setTab={setTab}
                sections={sections}
            />
        </>
    );
}
