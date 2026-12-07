"use client";

import type { InstanceConfigState } from "@repo/database/instance-config/resolve";
import { Spinner } from "@repo/design-system/components/spinner";
import { Tabs, TabsContent } from "@repo/design-system/components/tabs";
import type { AdminSettingsState } from "@repo/notifications/store";
import dynamic from "next/dynamic";
import { type ReactElement, useState } from "react";
import { ViewTabsList } from "../../wealth/shared/view-tabs";
import { WorkspaceContainer } from "../../wealth/shared/workspace-container";
import { useSettingsAction } from "../shared/use-settings-action";
import { AboutPanel } from "./about";
import { ActivityPanel } from "./activity";
import { CONFIG_TABS } from "./config-sections";
import { InstanceConfigForm } from "./configuration";
import { IntegrationsPanel } from "./integrations";
import { ProPanel } from "./pro";
import type { ApplicationSections } from "./sections";
import { UsersPanel } from "./users";

// Keep the operational panels off the General tab's initial JavaScript path
const JobsPanel = dynamic(
    () => import("./jobs").then((panel) => panel.JobsPanel),
    {
        loading: () => <PanelLoading label="Loading jobs…" />,
    },
);

const LogsPanel = dynamic(
    () => import("./log-stream").then((panel) => panel.LogsPanel),
    { loading: () => <PanelLoading label="Loading application logs…" /> },
);

const BackupsPanel = dynamic(
    () => import("./backups").then((panel) => panel.BackupsPanel),
    { loading: () => <PanelLoading label="Loading backups…" /> },
);

/**
 * Keeps role drafts local to the page of users from which their values were loaded.
 *
 * @param props - The loaded settings, active tab, role page and refresh handlers.
 * @returns The configuration form and the selected settings panel.
 */
export const SettingsForm = ({
    state,
    config,
    reloadConfig,
    page,
    setPage,
    tab,
    setTab,
    sections,
}: {
    state: AdminSettingsState;
    config: InstanceConfigState;
    reloadConfig: () => Promise<InstanceConfigState>;
    page: number;
    setPage: (page: number) => void;
    tab: string;
    setTab: (tab: string) => void;
    sections: ApplicationSections;
}): ReactElement => {
    const [roleDraft, setRoleDraft] = useState<{
        page: number;
        values: Record<string, "admin" | "user">;
    }>({ page, values: {} });
    const roles = roleDraft.page === page ? roleDraft.values : {};
    const feedback = useSettingsAction(true);

    return (
        <>
            <WorkspaceContainer className="py-6 lg:py-12 lg:pb-12">
                <h1 className="flex items-center gap-2.5 text-2xl leading-tight font-bold tracking-tight">
                    Application settings
                </h1>
            </WorkspaceContainer>

            <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-5">
                <div className="relative flex h-auto w-full flex-wrap items-end justify-between gap-4 bg-transparent p-0 before:absolute before:inset-x-0 before:-bottom-px before:h-px before:bg-border">
                    <div className="mx-auto w-full max-w-360 px-4 sm:px-7">
                        <ViewTabsList
                            label="Application settings"
                            items={[
                                ...CONFIG_TABS,
                                { value: "jobs", label: "Jobs" },
                                { value: "backups", label: "Backups" },
                                { value: "pro", label: "Stash Pro" },
                                { value: "users", label: "Users" },
                                { value: "activity", label: "Activity" },
                                { value: "logs", label: "Application logs" },
                                { value: "about", label: "About" },
                            ]}
                        />
                    </div>
                </div>

                <WorkspaceContainer refined className="pt-6!">
                    <InstanceConfigForm
                        state={config}
                        encryptionReady={state.encryptionReady}
                        tab={tab}
                        setTab={setTab}
                        reload={reloadConfig}
                        generatePushKeys={async () => {
                            const saved = await feedback.action(
                                { action: "generate_push_keys" },
                                "Push signing keys generated.",
                            );

                            return saved ? reloadConfig() : null;
                        }}
                    />

                    <TabsContent value="integrations" keepMounted>
                        <IntegrationsPanel
                            state={config}
                            reload={reloadConfig}
                            encryptionReady={state.encryptionReady}
                        />
                    </TabsContent>

                    {feedback.error && (
                        <p role="alert" className="text-sm text-red-600">
                            {feedback.error}
                        </p>
                    )}

                    {feedback.message && tab === "users" && (
                        <p role="status" className="text-sm text-primary">
                            {feedback.message}
                        </p>
                    )}

                    <TabsContent value="users">
                        <UsersPanel
                            state={state}
                            page={page}
                            onPage={setPage}
                            roles={roles}
                            onRoleChange={(id, role) =>
                                setRoleDraft({
                                    page,
                                    values: { ...roles, [id]: role },
                                })
                            }
                            busy={feedback.mutation.isPending}
                            action={feedback.action}
                            heading={sections.users}
                        />
                    </TabsContent>

                    <TabsContent value="activity" className="space-y-6">
                        <ActivityPanel state={state} sections={sections} />
                    </TabsContent>

                    <TabsContent value="jobs">
                        {tab === "jobs" && <JobsPanel />}
                    </TabsContent>

                    <TabsContent value="logs">
                        {tab === "logs" && <LogsPanel />}
                    </TabsContent>

                    <TabsContent value="backups">
                        {tab === "backups" && <BackupsPanel />}
                    </TabsContent>

                    <TabsContent value="pro">
                        {tab === "pro" && <ProPanel />}
                    </TabsContent>

                    <TabsContent value="about">
                        {tab === "about" && <AboutPanel config={config} />}
                    </TabsContent>
                </WorkspaceContainer>
            </Tabs>
        </>
    );
};

/**
 * Announces the active panel while its code loads.
 *
 * @param props - The loading message for the selected settings panel.
 * @returns A visible loading status for the selected panel.
 */
const PanelLoading = ({ label }: { label: string }): ReactElement => (
    <p
        role="status"
        className="flex min-h-32 items-center gap-2 py-6 text-sm text-kumo-subtle"
    >
        <Spinner aria-hidden="true" className="size-4" />

        {label}
    </p>
);
