"use client";

import { Button } from "@repo/design-system/components/button";
import { channels } from "@repo/notifications/schemas";
import type { ReactElement } from "react";
import { useUrlTab } from "@/lib/navigation/use-url-tab";
import { useNotificationSettings } from "@/lib/notifications/client";
import { settingsAccessDenied } from "@/lib/notifications/settings-response";
import { ToggleSample } from "../../loading/fields";
import { RefreshNotice } from "../../wealth/shared/load-state";
import { SettingsLoading } from "../shared/settings-loading";
import { PreferencesForm } from "./preferences";
import type { NotificationSections } from "./sections";

/**
 * Restores the notification channel from the URL and handles settings access or loading
 * failures.
 *
 * @param props - The available channel sections.
 */
export const NotificationsContent = ({
    sections,
}: {
    sections: NotificationSections;
}): ReactElement => {
    const query = useNotificationSettings();
    const [tab, setTab] = useUrlTab({
        values: channels,
        defaultValue: "email",
    });

    if (query.isPending)
        return (
            <SettingsLoading
                label="Loading your notification settings…"
                tabs={channels}
            >
                <ToggleSample label="Email notifications" />
                <ToggleSample label="Monthly digest" />
            </SettingsLoading>
        );

    // Revocation invalidates the draft even if the last successful response is still cached
    if (!query.data || settingsAccessDenied(query.error))
        return (
            <div role="alert">
                <p>{query.error?.message ?? "Settings could not be loaded"}</p>

                <Button
                    disabled={query.isFetching}
                    onClick={() => query.refetch()}
                    variant="secondary"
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

            <PreferencesForm
                key={query.data.version}
                state={query.data}
                tab={tab}
                setTab={setTab}
                sections={sections}
            />
        </>
    );
};
