import { Tabs, TabsContent } from "@repo/design-system/components/tabs";
import { type Channel, channels } from "@repo/notifications/schemas";
import { type ReactNode, useState } from "react";
import { flushSync } from "react-dom";
import { Section, SectionContent } from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { ViewTabsList } from "../../wealth/shared/view-tabs";
import { channelDetails } from "../shared/channel-details";
import { ToggleRow } from "../shared/toggle-row";
import type { SettingsAction } from "../shared/use-settings-action";
import { EmailProviderFields } from "./email-provider-fields";
import type { ProviderFieldsProps } from "./provider-types";
import { PushProviderFields } from "./push-provider-fields";
import { SmsProviderFields } from "./sms-provider-fields";

export function ProvidersPanel({
    state,
    settings,
    onChange,
    credentials,
    onCredentialChange,
    busy,
    action,
    onInvalid,
    headings,
}: ProviderFieldsProps & {
    busy: boolean;
    action: SettingsAction;
    onInvalid: () => void;
    headings: Record<Channel, ReactNode>;
}) {
    const [tab, setTab] = useState("email");
    const fields = {
        state,
        settings,
        onChange,
        credentials,
        onCredentialChange,
    };
    return (
        <>
            {!state.encryptionReady && (
                <p
                    role="alert"
                    className="rounded-lg border border-amber-300 p-4 text-sm"
                >
                    Set STASH_INTEGRATION_ENCRYPTION_KEY on the web and API
                    applications before saving provider secrets. Both
                    applications must use the same key.
                </p>
            )}
            <Tabs value={tab} onValueChange={setTab} className="gap-5">
                <ViewTabsList
                    label="Notification providers"
                    items={channels.map((channel) => {
                        const Icon = channelDetails[channel].icon;
                        return {
                            value: channel,
                            label: channelDetails[channel].title,
                            icon: (
                                <Icon className="size-4" aria-hidden="true" />
                            ),
                        };
                    })}
                />
                {channels.map((channel) => (
                    <TabsContent
                        key={channel}
                        value={channel}
                        keepMounted
                        onInvalidCapture={() =>
                            flushSync(() => {
                                onInvalid();
                                setTab(channel);
                            })
                        }
                    >
                        <Section>
                            {headings[channel]}
                            <SectionContent>
                                <ToggleRow
                                    label={`Enable ${channel === "sms" ? "SMS" : channelDetails[channel].title.toLowerCase()}`}
                                    description={
                                        channel === "sms"
                                            ? "Twilio charges apply. People must choose SMS alerts and add their own mobile number."
                                            : "Allow delivery to people who select this channel. Turning this off also cancels queued messages when processed."
                                    }
                                    checked={settings[`${channel}Enabled`]}
                                    onChange={(value) =>
                                        onChange({
                                            [`${channel}Enabled`]: value,
                                        })
                                    }
                                />
                                {channel === "email" && (
                                    <EmailProviderFields {...fields} />
                                )}
                                {channel === "push" && (
                                    <PushProviderFields
                                        state={state}
                                        settings={settings}
                                        onChange={onChange}
                                        busy={busy}
                                        action={action}
                                    />
                                )}
                                {channel === "discord" && (
                                    <p className="text-kumo-subtle text-sm">
                                        Each person saves a channel webhook in
                                        their notification settings. Messages
                                        contain a generic alert and a link to
                                        Stash. Mentions are disabled and no
                                        financial details are sent to shared
                                        channels.
                                    </p>
                                )}
                                {channel === "sms" && (
                                    <SmsProviderFields {...fields} />
                                )}
                            </SectionContent>
                        </Section>
                    </TabsContent>
                ))}
            </Tabs>
            <p className="text-kumo-subtle text-sm">
                Save provider settings first, then send a test to your own saved
                destination from{" "}
                <TextLink href="/settings/notifications">
                    your notifications
                </TextLink>
                .
            </p>
        </>
    );
}
