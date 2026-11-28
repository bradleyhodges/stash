"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { Tabs } from "@repo/design-system/components/tabs";
import {
    type Channel,
    channels,
    type EventType,
    notificationCommand,
    preferencesSchema,
} from "@repo/notifications/schemas";
import type { UserNotificationState } from "@repo/notifications/store";
import { useState } from "react";

import {
    AppFormProvider,
    focusFormError,
    useAppForm,
} from "../../wealth/forms/form-state";
import { schemaErrors } from "../../wealth/forms/schema-errors";
import { Section, SectionContent } from "../../wealth/shared/section";
import { ViewTabsList } from "../../wealth/shared/view-tabs";
import { channelDetails } from "../shared/channel-details";
import { DeliveryHistory } from "../shared/delivery-history";
import { useSettingsAction } from "../shared/use-settings-action";
import { ChannelPanel } from "./channel-panel";
import type { NotificationSections } from "./sections";
import { TimingFields } from "./timing-fields";
import { usePushDevices } from "./use-push-devices";

export function PreferencesForm({
    state,
    tab,
    setTab,
    sections,
}: {
    state: UserNotificationState;
    tab: string;
    setTab: (tab: string) => void;
    sections: NotificationSections;
}) {
    // Refetches keep the user's draft. The parent remounts it when the saved preference version changes.
    // react-doctor-disable-next-line no-derived-useState
    const [prefs, setPrefs] = useState(state.preferences);
    const [webhook, setWebhook] = useState("");
    const [clearWebhook, setClearWebhook] = useState(false);
    const feedback = useSettingsAction();
    const push = usePushDevices(state.vapidPublicKey, feedback);
    const busy = feedback.mutation.isPending || push.busy;
    const toggle = (channel: Channel, event: EventType, value: boolean) =>
        setPrefs({
            ...prefs,
            [channel]: value
                ? [...prefs[channel], event]
                : prefs[channel].filter((item) => item !== event),
        });
    const command = () => ({
        action: "preferences",
        version: state.version,
        preferences: prefs,
        ...(clearWebhook
            ? { discordWebhook: "" }
            : webhook
              ? { discordWebhook: webhook }
              : {}),
    });
    const form = useAppForm(() =>
        Object.fromEntries(
            Object.entries(schemaErrors(notificationCommand, command())).map(
                ([name, message]) => [
                    name.replace(/^preferences\./, ""),
                    message,
                ],
            ),
        ),
    );
    async function save() {
        const parsed = preferencesSchema.safeParse(prefs);
        if (!parsed.success) {
            feedback.setError(
                parsed.error.issues[0]?.message ?? "Check your settings",
            );

            return;
        }
        const saved = await feedback.action(
            command(),
            "Notification preferences saved.",
        );
        if (saved) form.methods.reset(form.methods.getValues());
    }

    return (
        <AppFormProvider form={form}>
            <div className="space-y-6">
                {sections.digestPreview}
                <form
                    noValidate
                    onSubmit={form.methods.handleSubmit(save, () =>
                        focusFormError(form),
                    )}
                    className="space-y-6"
                >
                    <Tabs
                        value={tab}
                        onValueChange={setTab}
                        className="min-w-0 gap-5"
                    >
                        <ViewTabsList
                            label="Notification channels"
                            items={channels.map((channel) => {
                                const Icon = channelDetails[channel].icon;

                                return {
                                    value: channel,
                                    label: `${channelDetails[channel].title} (${prefs[channel].length})`,
                                    icon: (
                                        <Icon
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                    ),
                                };
                            })}
                        />
                        {channels.map((channel) => (
                            <ChannelPanel
                                key={channel}
                                channel={channel}
                                heading={sections.channels[channel]}
                                state={state}
                                prefs={prefs}
                                onPhoneChange={(phone) =>
                                    setPrefs({ ...prefs, phone })
                                }
                                webhook={webhook}
                                onWebhookChange={setWebhook}
                                clearWebhook={clearWebhook}
                                onClearWebhookChange={setClearWebhook}
                                push={push}
                                busy={busy}
                                toggle={toggle}
                                action={feedback.action}
                                onInvalid={() => setTab(channel)}
                            />
                        ))}
                    </Tabs>
                    <Section>
                        {sections.timing}
                        <SectionContent>
                            <TimingFields
                                preferences={prefs}
                                onChange={(patch) =>
                                    setPrefs({ ...prefs, ...patch })
                                }
                            />
                        </SectionContent>
                    </Section>
                    {feedback.error && (
                        <p role="alert" className="text-sm text-red-600">
                            {feedback.error}
                        </p>
                    )}
                    {feedback.message && (
                        <p role="status" className="text-sm text-primary">
                            {feedback.message}
                        </p>
                    )}
                    <div className="flex items-center justify-end gap-3 border-t border-kumo-line pt-4">
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={busy}
                            loading={feedback.mutation.isPending}
                        >
                            Save preferences
                        </Button>
                    </div>
                </form>
                <Section>
                    {sections.history}
                    <SectionContent>
                        <DeliveryHistory rows={state.history ?? []} />
                    </SectionContent>
                </Section>
            </div>
        </AppFormProvider>
    );
}
