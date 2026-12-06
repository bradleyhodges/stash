import { Button } from "@repo/design-system/components/kumo/components/button";
import { TabsContent } from "@repo/design-system/components/tabs";
import {
    type Channel,
    type EventType,
    eventLabels,
    events,
    type NotificationPreferences,
} from "@repo/notifications/schemas";
import type { UserNotificationState } from "@repo/notifications/store";
import type { ReactElement, ReactNode } from "react";
import { Field } from "../../../wealth/forms/field";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../../wealth/shared/section";
import { TextLink } from "../../../wealth/shared/text-link";
import { CHANNEL_DETAILS } from "../../shared/channel-details";
import { ToggleRow } from "../../shared/toggle-row";
import type { SettingsAction } from "../../shared/use-settings-action";
import { PushDevices } from "../push";
import type { usePushDevices } from "../push/use-devices";

interface ChannelPanelProps {
    channel: Channel;
    heading: ReactNode;
    state: UserNotificationState;
    prefs: NotificationPreferences;
    onPhoneChange: (value: string) => void;
    webhook: string;
    onWebhookChange: (value: string) => void;
    clearWebhook: boolean;
    onClearWebhookChange: (value: boolean) => void;
    push: ReturnType<typeof usePushDevices>;
    busy: boolean;
    toggle: (channel: Channel, event: EventType, value: boolean) => void;
    action: SettingsAction;
    onInvalid: () => void;
}

/** Render existing channel opt-ins, limiting instance alerts to current administrators. */
export const ChannelPanel = ({
    channel,
    heading,
    state,
    prefs,
    onPhoneChange,
    webhook,
    onWebhookChange,
    clearWebhook,
    onClearWebhookChange,
    push,
    busy,
    toggle,
    action,
    onInvalid,
}: ChannelPanelProps): ReactElement => {
    const descriptions: Record<EventType, string> = {
        monthly_digest: `Your previous month, ready on day ${state.digestDay} from ${String(state.digestHour).padStart(2, "0")}:00 in your time zone. The full digest arrives by email; push links to Stash.`,
        bill_due:
            "A daily reminder when planned bills fall within your chosen lead time. This does not confirm whether a bill has been paid.",
        large_purchase:
            "A daily heads-up for yesterday's posted bank expenses above your chosen amount. Transfers are excluded.",
        rent_overdue:
            "A daily alert when matched, settled rent is short after its due date. Checks start from each agreement's saved next due date and include matched refunds and reversals. Delayed feeds can change the result.",
        pro_issue:
            "Administrator alerts when a Pro license or entitlement check needs attention. At most one alert every six hours per channel; previously confirmed features stay enabled.",
    };

    return (
        <TabsContent value={channel} keepMounted onInvalidCapture={onInvalid}>
            <Section>
                <SectionHeader>
                    {heading}

                    <span className="rounded-md border border-kumo-line px-2 py-1 text-sm">
                        {state.providers[channel]
                            ? "Available"
                            : "Not enabled by admin"}
                    </span>
                </SectionHeader>

                <SectionContent>
                    {!state.providers[channel] && (
                        <p className="text-sm text-kumo-subtle">
                            You can save your preferences now. Delivery starts
                            only when an administrator enables this channel.
                            {state.role === "admin" && (
                                <>
                                    {" "}
                                    <TextLink href="/settings/application">
                                        Configure providers
                                    </TextLink>
                                </>
                            )}
                        </p>
                    )}

                    {channel === "email" && (
                        <p className="text-sm text-kumo-subtle">
                            Emails go to your Stash account address. The digest
                            includes financial details; other alerts invite you
                            back to Stash.
                        </p>
                    )}

                    {channel === "discord" && (
                        <div className="max-w-xl space-y-3">
                            <Field
                                label="Private channel webhook"
                                name="discordWebhook"
                                type="password"
                                value={webhook}
                                autoComplete="off"
                                onChange={(event) =>
                                    onWebhookChange(event.target.value)
                                }
                                placeholder={
                                    state.discordConfigured
                                        ? "Saved securely — enter a new URL to replace"
                                        : "https://discord.com/api/webhooks/…"
                                }
                                help="Create a webhook under your Discord channel's Integrations settings. Use a private channel. Stash sends generic alerts, with mentions disabled."
                            />

                            <ToggleRow
                                label="Remove saved webhook"
                                description="Also turn off your Discord alert selections before saving."
                                checked={clearWebhook}
                                onChange={onClearWebhookChange}
                            />
                        </div>
                    )}

                    {channel === "sms" && (
                        <div className="max-w-sm">
                            <Field
                                label="Mobile number"
                                name="phone"
                                type="tel"
                                value={prefs.phone}
                                onChange={(event) =>
                                    onPhoneChange(event.target.value)
                                }
                                placeholder="+61412345678"
                                hint="Use your own number, including the country code. Selecting SMS alerts opts you in; turn them off here any time."
                            />
                        </div>
                    )}

                    {channel === "push" && (
                        <PushDevices
                            devices={state.devices}
                            enabled={state.providers.push}
                            busy={busy}
                            push={push}
                        />
                    )}

                    <div>
                        {events
                            .filter(
                                (event) =>
                                    event !== "pro_issue" ||
                                    state.role === "admin",
                            )
                            .filter(
                                (event) =>
                                    event !== "monthly_digest" ||
                                    channel === "email" ||
                                    channel === "push",
                            )
                            .map((event) => {
                                // There are five supported events per channel
                                // react-doctor-disable-next-line js-set-map-lookups
                                const checked = prefs[channel].includes(event);
                                return (
                                    <ToggleRow
                                        key={event}
                                        label={eventLabels[event]}
                                        description={descriptions[event]}
                                        checked={checked}
                                        onChange={(value) =>
                                            toggle(channel, event, value)
                                        }
                                    />
                                );
                            })}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={busy || !state.providers[channel]}
                            onClick={() =>
                                action(
                                    { action: "test", channel },
                                    "Test queued. Check delivery history after the next five-minute processing run.",
                                )
                            }
                        >
                            Send test{" "}
                            {CHANNEL_DETAILS[channel].title.toLowerCase()}
                        </Button>

                        <span className="text-sm text-kumo-subtle">
                            Uses saved details. One test every ten minutes; SMS
                            charges may apply.
                        </span>
                    </div>
                </SectionContent>
            </Section>
        </TabsContent>
    );
};
