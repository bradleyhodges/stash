"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Tabs, TabsContent } from "@repo/design-system/components/tabs";
import { adminCommand, settingsSchema } from "@repo/notifications/schemas";
import type { AdminSettingsState } from "@repo/notifications/store";
import { useState } from "react";
import {
    AppFormProvider,
    focusFormError,
    useAppForm,
} from "../../wealth/forms/form-state";
import { schemaErrors } from "../../wealth/forms/schema-errors";
import { ViewTabsList } from "../../wealth/shared/view-tabs";
import { useSettingsAction } from "../shared/use-settings-action";
import { ActivityPanel } from "./activity-panel";
import { GeneralFields } from "./general-fields";
import { LogsPanel } from "./logs-panel";
import type { CredentialDraft } from "./provider-types";
import { ProvidersPanel } from "./providers-panel";
import type { ApplicationSections } from "./sections";
import { UsersPanel } from "./users-panel";

export function SettingsForm({
    state,
    page,
    setPage,
    tab,
    setTab,
    sections,
}: {
    state: AdminSettingsState;
    page: number;
    setPage: (page: number) => void;
    tab: string;
    setTab: (tab: string) => void;
    sections: ApplicationSections;
}) {
    const [settings, setSettings] = useState(state.settings);
    const [credentials, setCredentials] = useState<CredentialDraft>({
        resend: "",
        twilio: "",
        clearResend: false,
        clearTwilio: false,
    });
    const [roles, setRoles] = useState<Record<string, "admin" | "user">>({});
    const feedback = useSettingsAction(true);
    const command = () => ({
        action: "settings",
        version: state.version,
        settings,
        ...(credentials.clearResend
            ? { resendToken: "" }
            : credentials.resend
              ? { resendToken: credentials.resend }
              : {}),
        ...(credentials.clearTwilio
            ? { twilioAuthToken: "" }
            : credentials.twilio
              ? { twilioAuthToken: credentials.twilio }
              : {}),
    });
    const form = useAppForm(() =>
        Object.fromEntries(
            Object.entries(schemaErrors(adminCommand, command())).map(
                ([name, message]) => [name.replace(/^settings\./, ""), message],
            ),
        ),
    );
    async function save() {
        const parsed = settingsSchema.safeParse(settings);
        if (!parsed.success) {
            feedback.setError(
                parsed.error.issues[0]?.message ?? "Check the settings",
            );
            return;
        }
        const saved = await feedback.action(
            command(),
            "Application settings saved.",
        );
        if (saved) form.methods.reset(form.methods.getValues());
    }
    return (
        <AppFormProvider form={form}>
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4">
                    {sections.accessDescription}
                    <span className="rounded-md border border-kumo-line bg-background px-2 py-1 text-sm">
                        Credentials{" "}
                        {state.encryptionReady
                            ? "encrypted at rest"
                            : "need encryption setup"}
                    </span>
                </div>

                <Tabs
                    value={tab}
                    onValueChange={setTab}
                    className="min-w-0 gap-5"
                >
                    <ViewTabsList
                        label="Application settings"
                        items={[
                            { value: "general", label: "General" },
                            {
                                value: "providers",
                                label: "Notification providers",
                            },
                            { value: "users", label: "Users" },
                            { value: "activity", label: "Activity" },
                            { value: "logs", label: "Application logs" },
                        ]}
                    />

                    <form
                        noValidate
                        onSubmit={form.methods.handleSubmit(save, () =>
                            focusFormError(form),
                        )}
                        className="space-y-6"
                    >
                        <TabsContent
                            value="general"
                            onInvalidCapture={() => setTab("general")}
                            keepMounted
                            className="space-y-6 py-5"
                        >
                            <div className="mb-8 space-y-1">
                                <h2 className="flex items-center gap-2.5 font-bold text-xl! leading-tight tracking-tight">
                                    General settings
                                </h2>
                                <p className="text-base text-kumo-subtle">
                                    Configure global and default settings for
                                    Stash.
                                </p>
                            </div>

                            <GeneralFields
                                settings={settings}
                                encryptionReady={state.encryptionReady}
                                onChange={(patch) =>
                                    setSettings({ ...settings, ...patch })
                                }
                                sections={sections}
                            />
                        </TabsContent>

                        <TabsContent
                            value="providers"
                            keepMounted
                            className="space-y-6"
                        >
                            <ProvidersPanel
                                state={state}
                                settings={settings}
                                onChange={(patch) =>
                                    setSettings({ ...settings, ...patch })
                                }
                                credentials={credentials}
                                onCredentialChange={(patch) =>
                                    setCredentials({ ...credentials, ...patch })
                                }
                                busy={feedback.mutation.isPending}
                                action={feedback.action}
                                onInvalid={() => setTab("providers")}
                                headings={sections.providers}
                            />
                        </TabsContent>
                        {feedback.error && (
                            <p role="alert" className="text-red-600 text-sm">
                                {feedback.error}
                            </p>
                        )}
                        {feedback.message && (
                            <p role="status" className="text-primary text-sm">
                                {feedback.message}
                            </p>
                        )}
                        {(tab === "general" || tab === "providers") && (
                            <div className="flex justify-end">
                                <Button
                                    variant="primary"
                                    type="submit"
                                    disabled={feedback.mutation.isPending}
                                    loading={feedback.mutation.isPending}
                                >
                                    {tab === "general"
                                        ? "Save application settings"
                                        : "Save provider settings"}
                                </Button>
                            </div>
                        )}
                    </form>
                    <TabsContent value="users">
                        <UsersPanel
                            state={state}
                            page={page}
                            onPage={setPage}
                            roles={roles}
                            onRoleChange={(id, role) =>
                                setRoles({ ...roles, [id]: role })
                            }
                            busy={feedback.mutation.isPending}
                            action={feedback.action}
                            heading={sections.users}
                        />
                    </TabsContent>
                    <TabsContent value="activity" className="space-y-6">
                        <ActivityPanel state={state} sections={sections} />
                    </TabsContent>
                    <TabsContent value="logs">
                        {tab === "logs" && <LogsPanel />}
                    </TabsContent>
                </Tabs>
            </div>
        </AppFormProvider>
    );
}
