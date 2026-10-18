"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { useState } from "react";
import { useUrlTab } from "@/lib/navigation/use-url-tab";
import { useApplicationSettings } from "@/lib/notifications/client";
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
    if (query.isError)
        return (
            <div role="alert">
                <p>{query.error.message}</p>
                <Button variant="secondary" onClick={() => query.refetch()}>
                    Try again
                </Button>
            </div>
        );

    return (
        <SettingsForm
            key={`${query.data.version}-${page}`}
            state={query.data}
            page={page}
            setPage={setPage}
            tab={tab}
            setTab={setTab}
            sections={sections}
        />
    );
}
