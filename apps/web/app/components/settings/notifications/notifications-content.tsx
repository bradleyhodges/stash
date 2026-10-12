"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { channels } from "@repo/notifications/schemas";
import { useUrlTab } from "@/lib/navigation/use-url-tab";
import { useNotificationSettings } from "@/lib/notifications/client";
import { PreferencesForm } from "./preferences-form";
import type { NotificationSections } from "./sections";

export function NotificationsContent({
    sections,
}: {
    sections: NotificationSections;
}) {
    const query = useNotificationSettings();
    const [tab, setTab] = useUrlTab({
        values: channels,
        defaultValue: "email",
    });
    if (query.isPending)
        return <p role="status">Loading your notification settings…</p>;
    if (query.isError)
        return (
            <div role="alert">
                <p>{query.error.message}</p>
                <Button onClick={() => query.refetch()} variant="secondary">
                    Try again
                </Button>
            </div>
        );
    return (
        <PreferencesForm
            key={query.data.version}
            state={query.data}
            tab={tab}
            setTab={setTab}
            sections={sections}
        />
    );
}
