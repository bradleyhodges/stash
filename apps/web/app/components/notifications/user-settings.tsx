"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Tabs, TabsContent } from "@repo/design-system/components/tabs";
import {
    type Channel,
    channels,
    type EventType,
    eventLabels,
    events,
    preferencesSchema,
} from "@repo/notifications/schemas";
import type { UserNotificationState } from "@repo/notifications/store";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import {
    useNotificationSettings,
    useSettingsMutation,
} from "@/lib/notifications/client";
import {
    currentPushHash,
    registerPush,
    unsubscribeCurrentPush,
} from "@/lib/notifications/push";
import { Field, FormGrid, NumberField } from "../wealth/form";
import { ViewTabsList } from "../wealth/view-tabs";
import { Section, TextLink, Workspace } from "../wealth/workspace";
import { channelDetails, DeliveryHistory, ToggleRow } from "./shared";

export function UserNotificationSettings() {
    const query = useNotificationSettings();
    const [tab, setTab] = useState("email");
    return (
        <Workspace
            refined
            title="Notifications"
            actions={
                <TextLink href="/settings/preferences">Preferences</TextLink>
            }
        >
            {query.isPending ? (
                <p role="status">Loading your notification settings…</p>
            ) : query.isError ? (
                <div role="alert">
                    <p>{query.error.message}</p>
                    <Button onClick={() => query.refetch()} variant="secondary">
                        Try again
                    </Button>
                </div>
            ) : (
                <Preferences
                    key={query.data.version}
                    state={query.data}
                    tab={tab}
                    setTab={setTab}
                />
            )}
        </Workspace>
    );
}
function Preferences({
    state,
    tab,
    setTab,
}: {
    state: UserNotificationState;
    tab: string;
    setTab: (tab: string) => void;
}) {
    const [prefs, setPrefs] = useState(state.preferences);
    const [webhook, setWebhook] = useState("");
    const [clearWebhook, setClearWebhook] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const mutation = useSettingsMutation();
    const [deviceBusy, setDeviceBusy] = useState(false);
    const [currentHash, setCurrentHash] = useState<string | null>(null);
    useEffect(() => {
        let active = true;
        currentPushHash()
            .then((hash) => {
                if (active) setCurrentHash(hash);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);
    const busy = mutation.isPending || deviceBusy;
    const toggle = (channel: Channel, event: EventType, value: boolean) =>
        setPrefs({
            ...prefs,
            [channel]: value
                ? [...prefs[channel], event]
                : prefs[channel].filter((e) => e !== event),
        });
    async function action(command: unknown, success: string) {
        setError("");
        setMessage("");
        try {
            await mutation.mutateAsync(command);
            setMessage(success);
            toast.success(success);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Please try again");
        }
    }
    async function save(event: React.FormEvent) {
        event.preventDefault();
        const parsed = preferencesSchema.safeParse(prefs);
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Check your settings");
            return;
        }
        await action(
            {
                action: "preferences",
                version: state.version,
                preferences: parsed.data,
                ...(clearWebhook
                    ? { discordWebhook: "" }
                    : webhook
                      ? { discordWebhook: webhook }
                      : {}),
            },
            "Notification preferences saved.",
        );
    }
    async function addDevice() {
        setError("");
        setDeviceBusy(true);
        let result: Awaited<ReturnType<typeof registerPush>> | undefined;
        try {
            result = await registerPush(state.vapidPublicKey);
            await mutation.mutateAsync({
                action: "subscribe",
                label: /iPhone|iPad/.test(navigator.userAgent)
                    ? "iPhone or iPad"
                    : /Android/.test(navigator.userAgent)
                      ? "Android browser"
                      : /Firefox/.test(navigator.userAgent)
                        ? "Firefox browser"
                        : /Edg/.test(navigator.userAgent)
                          ? "Edge browser"
                          : /Chrome/.test(navigator.userAgent)
                            ? "Chrome browser"
                            : "Safari browser",
                subscription: {
                    endpoint: result.subscription.endpoint,
                    keys: result.subscription.toJSON().keys,
                },
            });
            setCurrentHash(await currentPushHash());
            setMessage(
                "This browser is registered. Choose your alerts and save below.",
            );
        } catch (e) {
            if (result?.created)
                await result.subscription.unsubscribe().catch(() => false);
            setError(
                e instanceof Error ? e.message : "Browser registration failed",
            );
        } finally {
            setDeviceBusy(false);
        }
    }
    const descriptions: Record<EventType, string> = {
        monthly_digest: `Your previous month, ready on day ${state.digestDay} from ${String(state.digestHour).padStart(2, "0")}:00 in your time zone. The full digest arrives by email; push links to Stash.`,
        bill_due:
            "A daily reminder when planned bills fall within your chosen lead time. This does not confirm whether a bill has been paid.",
        large_purchase:
            "A daily heads-up for yesterday’s posted bank expenses above your chosen amount. Transfers are excluded.",
    };
    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4 text-sm">
                <div>
                    <strong>Your monthly perspective</strong>
                    <p className="mt-1 text-kumo-subtle text-sm">
                        See the email with your cached data before opting in.
                        Previewing sends nothing.
                    </p>
                </div>
                <TextLink href="/settings/notifications/digest">
                    Preview monthly digest
                </TextLink>
            </div>
            <form onSubmit={save} className="space-y-6">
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
                        <TabsContent
                            key={channel}
                            value={channel}
                            keepMounted
                            onInvalidCapture={() =>
                                flushSync(() => setTab(channel))
                            }
                        >
                            <Section
                                title={channelDetails[channel].title}
                                help={channelDetails[channel].description}
                                actions={
                                    <span className="rounded-md border border-kumo-line px-2 py-1 text-sm">
                                        {state.providers[channel]
                                            ? "Available"
                                            : "Not enabled by admin"}
                                    </span>
                                }
                            >
                                {!state.providers[channel] && (
                                    <p className="text-kumo-subtle text-sm">
                                        You can save your preferences now.
                                        Delivery starts only when an
                                        administrator enables this channel.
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
                                    <p className="text-kumo-subtle text-sm">
                                        Emails go to your Stash account address.
                                        The digest includes financial details;
                                        other alerts invite you back to Stash.
                                    </p>
                                )}
                                {channel === "discord" && (
                                    <div className="max-w-xl space-y-3">
                                        <Field
                                            label="Private channel webhook"
                                            type="password"
                                            value={webhook}
                                            autoComplete="off"
                                            onChange={(e) =>
                                                setWebhook(e.target.value)
                                            }
                                            placeholder={
                                                state.discordConfigured
                                                    ? "Saved securely — enter a new URL to replace"
                                                    : "https://discord.com/api/webhooks/…"
                                            }
                                            help="Create a webhook under your Discord channel’s Integrations settings. Use a private channel. Stash sends generic alerts, with mentions disabled."
                                        />
                                        <ToggleRow
                                            label="Remove saved webhook"
                                            description="Also turn off your Discord alert selections before saving."
                                            checked={clearWebhook}
                                            onChange={setClearWebhook}
                                        />
                                    </div>
                                )}
                                {channel === "sms" && (
                                    <div className="max-w-sm">
                                        <Field
                                            label="Mobile number"
                                            type="tel"
                                            value={prefs.phone}
                                            onChange={(e) =>
                                                setPrefs({
                                                    ...prefs,
                                                    phone: e.target.value,
                                                })
                                            }
                                            placeholder="+61412345678"
                                            hint="Use your own number, including the country code. Selecting SMS alerts opts you in; turn them off here any time."
                                        />
                                    </div>
                                )}
                                {channel === "push" && (
                                    <div className="space-y-3">
                                        <p className="text-kumo-subtle text-sm">
                                            Register each browser where you want
                                            notifications. On iPhone and iPad,
                                            open Stash from your Home Screen.
                                            Permission is requested only when
                                            you press the button.
                                        </p>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            disabled={
                                                !state.providers.push || busy
                                            }
                                            onClick={addDevice}
                                        >
                                            {state.devices?.some(
                                                (d) =>
                                                    d.endpoint_hash ===
                                                    currentHash,
                                            )
                                                ? "Update this browser"
                                                : "Enable on this browser"}
                                        </Button>
                                        <div className="divide-y divide-kumo-line">
                                            {state.devices?.map((device) => (
                                                <div
                                                    key={device.id}
                                                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                                                >
                                                    <div className="text-sm">
                                                        {device.label}
                                                        {device.endpoint_hash ===
                                                            currentHash && (
                                                            <span className="ml-2 text-primary text-sm">
                                                                This browser
                                                            </span>
                                                        )}
                                                        <p className="mt-1 text-kumo-subtle text-sm">
                                                            Added{" "}
                                                            {new Date(
                                                                device.created_at,
                                                            ).toLocaleDateString()}
                                                        </p>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        disabled={busy}
                                                        onClick={async () => {
                                                            if (
                                                                device.endpoint_hash ===
                                                                currentHash
                                                            ) {
                                                                try {
                                                                    await unsubscribeCurrentPush();
                                                                    setCurrentHash(
                                                                        null,
                                                                    );
                                                                } catch {
                                                                    setError(
                                                                        "Could not unsubscribe this browser. Please try again.",
                                                                    );
                                                                    return;
                                                                }
                                                            }
                                                            await action(
                                                                {
                                                                    action: "unsubscribe",
                                                                    id: device.id,
                                                                },
                                                                "Device removed.",
                                                            );
                                                        }}
                                                    >
                                                        Remove device
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                                <div>
                                    {events
                                        .filter(
                                            (event) =>
                                                event !== "monthly_digest" ||
                                                channel === "email" ||
                                                channel === "push",
                                        )
                                        .map((event) => (
                                            <ToggleRow
                                                key={event}
                                                label={eventLabels[event]}
                                                description={
                                                    descriptions[event]
                                                }
                                                checked={prefs[
                                                    channel
                                                ].includes(event)}
                                                onChange={(value) =>
                                                    toggle(
                                                        channel,
                                                        event,
                                                        value,
                                                    )
                                                }
                                            />
                                        ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-3 pt-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={
                                            busy || !state.providers[channel]
                                        }
                                        onClick={() =>
                                            action(
                                                { action: "test", channel },
                                                "Test queued. Check delivery history after the next five-minute processing run.",
                                            )
                                        }
                                    >
                                        Send test{" "}
                                        {channelDetails[
                                            channel
                                        ].title.toLowerCase()}
                                    </Button>
                                    <span className="text-kumo-subtle text-sm">
                                        Uses saved details. One test every ten
                                        minutes; SMS charges may apply.
                                    </span>
                                </div>
                            </Section>
                        </TabsContent>
                    ))}
                </Tabs>
                <Section
                    title="Timing and amounts"
                    help="Bank reporting dates and digest month boundaries use Australia/Perth, consistent with Income. The delivery hour uses your time zone."
                >
                    <FormGrid>
                        <Field
                            label="Delivery time zone"
                            value={prefs.timezone}
                            onChange={(e) =>
                                setPrefs({ ...prefs, timezone: e.target.value })
                            }
                            hint="For example, Australia/Perth"
                        />
                        <NumberField
                            label="Large purchase threshold"
                            prefix="$"
                            min="1"
                            max="10000000"
                            decimals={0}
                            required
                            value={prefs.largePurchaseAmount}
                            onInput={(e) =>
                                setPrefs({
                                    ...prefs,
                                    largePurchaseAmount: Number(
                                        e.currentTarget.value.replaceAll(
                                            ",",
                                            "",
                                        ),
                                    ),
                                })
                            }
                        />
                        <NumberField
                            decimals={0}
                            label="Bill reminder lead time"
                            suffix="days"
                            min="0"
                            max="14"
                            required
                            value={prefs.billLeadDays}
                            onInput={(e) =>
                                setPrefs({
                                    ...prefs,
                                    billLeadDays: Number(
                                        e.currentTarget.value.replaceAll(
                                            ",",
                                            "",
                                        ),
                                    ),
                                })
                            }
                        />
                    </FormGrid>
                </Section>
                {error && (
                    <p role="alert" className="text-red-600 text-sm">
                        {error}
                    </p>
                )}
                {message && (
                    <p role="status" className="text-primary text-sm">
                        {message}
                    </p>
                )}
                <div className="flex items-center justify-end gap-3 border-kumo-line border-t pt-4">
                    <Button type="submit" variant="primary" disabled={busy}>
                        Save preferences
                    </Button>
                </div>
            </form>
            <Section
                title="Delivery history"
                help="Recent attempts. Accepted means the provider received the request; it does not confirm that you read or received the message."
            >
                <DeliveryHistory rows={state.history ?? []} />
            </Section>
        </div>
    );
}
