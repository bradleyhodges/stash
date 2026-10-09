"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Tabs, TabsContent } from "@repo/design-system/components/tabs";
import { channels, settingsSchema } from "@repo/notifications/schemas";
import type { AdminSettingsState } from "@repo/notifications/store";
import { useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import {
    useApplicationSettings,
    useSettingsMutation,
} from "@/lib/notifications/client";
import {
    Field,
    FormGrid,
    NumberField,
    OptionalFields,
    SelectField,
} from "../wealth/form";
import { ViewTabsList } from "../wealth/view-tabs";
import { Section, TextLink, Workspace } from "../wealth/workspace";
import { channelDetails, DeliveryHistory, ToggleRow } from "./shared";

export function ApplicationSettings() {
    const [page, setPage] = useState(1);
    const [tab, setTab] = useState("general");
    const query = useApplicationSettings(page);
    return (
        <Workspace
            refined
            title="Application settings"
            actions={
                <TextLink href="/settings/notifications">
                    Your notifications
                </TextLink>
            }
        >
            {query.isPending ? (
                <p role="status">Loading application settings…</p>
            ) : query.isError ? (
                <div role="alert">
                    <p>{query.error.message}</p>
                    <Button variant="secondary" onClick={() => query.refetch()}>
                        Try again
                    </Button>
                </div>
            ) : (
                <Settings
                    key={`${query.data.version}-${page}`}
                    state={query.data}
                    page={page}
                    setPage={setPage}
                    tab={tab}
                    setTab={setTab}
                />
            )}
        </Workspace>
    );
}
function Settings({
    state,
    page,
    setPage,
    tab,
    setTab,
}: {
    state: AdminSettingsState;
    page: number;
    setPage: (page: number) => void;
    tab: string;
    setTab: (tab: string) => void;
}) {
    const [providerTab, setProviderTab] = useState<string>("email");
    const [settings, setSettings] = useState(state.settings);
    const [resend, setResend] = useState("");
    const [twilio, setTwilio] = useState("");
    const [clearResend, setClearResend] = useState(false),
        [clearTwilio, setClearTwilio] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const mutation = useSettingsMutation(true);
    const [roles, setRoles] = useState<Record<string, "admin" | "user">>({});
    async function action(command: unknown, message: string) {
        setError("");
        setNotice("");
        try {
            await mutation.mutateAsync(command);
            setNotice(message);
            toast.success(message);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Please try again");
        }
    }
    async function save(event: React.FormEvent) {
        event.preventDefault();
        const parsed = settingsSchema.safeParse(settings);
        if (!parsed.success) {
            setError(parsed.error.issues[0]?.message ?? "Check the settings");
            return;
        }
        await action(
            {
                action: "settings",
                version: state.version,
                settings: parsed.data,
                ...(clearResend
                    ? { resendToken: "" }
                    : resend
                      ? { resendToken: resend }
                      : {}),
                ...(clearTwilio
                    ? { twilioAuthToken: "" }
                    : twilio
                      ? { twilioAuthToken: twilio }
                      : {}),
            },
            "Application settings saved.",
        );
    }
    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4">
                <div className="text-sm">
                    <strong>Administrator access</strong>
                    <p className="mt-1 text-kumo-subtle text-sm">
                        Provider settings apply to everyone. Each person chooses
                        their own channels and alerts.
                    </p>
                </div>
                <span className="rounded-md border border-kumo-line bg-background px-2 py-1 text-sm">
                    Credentials{" "}
                    {state.encryptionReady
                        ? "encrypted at rest"
                        : "need encryption setup"}
                </span>
            </div>
            <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-5">
                <ViewTabsList
                    label="Application settings"
                    items={[
                        { value: "general", label: "General" },
                        { value: "providers", label: "Notification providers" },
                        { value: "users", label: "Users" },
                        { value: "activity", label: "Activity" },
                    ]}
                />
                <form onSubmit={save} className="space-y-6">
                    <TabsContent
                        value="general"
                        onInvalidCapture={() =>
                            flushSync(() => setTab("general"))
                        }
                        keepMounted
                        className="space-y-6"
                    >
                        <Section
                            title="Application identity"
                            help="The name and URL used in notification messages."
                        >
                            <FormGrid>
                                <Field
                                    label="Application name"
                                    required
                                    maxLength={60}
                                    value={settings.title}
                                    onChange={(e) =>
                                        setSettings({
                                            ...settings,
                                            title: e.target.value,
                                        })
                                    }
                                />
                                <Field
                                    label="Application URL"
                                    type="url"
                                    value={settings.applicationUrl}
                                    onChange={(e) =>
                                        setSettings({
                                            ...settings,
                                            applicationUrl: e.target.value,
                                        })
                                    }
                                    placeholder="https://stash.example.com"
                                    help="Use the HTTPS origin people open in their browser, without a path. Notification links point here. This does not change the deployment’s authentication or allowed-origin settings."
                                />
                            </FormGrid>
                        </Section>
                        <Section
                            title="Monthly digest schedule"
                            help="A review of the previous calendar month, sent only to people who have opted in."
                        >
                            <FormGrid>
                                <Field
                                    label="Default delivery time zone"
                                    value={settings.timezone}
                                    onChange={(e) =>
                                        setSettings({
                                            ...settings,
                                            timezone: e.target.value,
                                        })
                                    }
                                />
                                <NumberField
                                    decimals={0}
                                    label="Day of the month"
                                    min={1}
                                    max={28}
                                    value={settings.digestDay}
                                    onInput={(e) =>
                                        setSettings({
                                            ...settings,
                                            digestDay: Number(
                                                e.currentTarget.value.replaceAll(
                                                    ",",
                                                    "",
                                                ),
                                            ),
                                        })
                                    }
                                    help="Day 2 leaves time for month-end bank transactions to settle. Late data may still change totals. The job catches up later in the same month if the selected day is missed."
                                />
                                <NumberField
                                    decimals={0}
                                    label="Delivery hour (0–23)"
                                    min={0}
                                    max={23}
                                    value={settings.digestHour}
                                    onInput={(e) =>
                                        setSettings({
                                            ...settings,
                                            digestHour: Number(
                                                e.currentTarget.value.replaceAll(
                                                    ",",
                                                    "",
                                                ),
                                            ),
                                        })
                                    }
                                    hint="In each person’s delivery time zone; also used for daily bill and purchase alerts."
                                />
                            </FormGrid>
                        </Section>
                        <Section
                            title="Connections and financial preferences"
                            help="Bank accounts, Stripe credentials, transaction rules and planning assumptions belong to each person. Configure your own here."
                        >
                            <div className="flex flex-wrap gap-5 text-sm">
                                <TextLink href="/accounts">
                                    Bank connections
                                </TextLink>
                                <TextLink href="/income">
                                    Income and Stripe
                                </TextLink>
                                <TextLink href="/rules">
                                    Transaction rules
                                </TextLink>
                                <TextLink href="/planning">Planning</TextLink>
                            </div>
                        </Section>
                    </TabsContent>
                    <TabsContent
                        value="providers"
                        keepMounted
                        className="space-y-6"
                    >
                        {!state.encryptionReady && (
                            <p
                                role="alert"
                                className="rounded-lg border border-amber-300 p-4 text-sm"
                            >
                                Set STASH_INTEGRATION_ENCRYPTION_KEY on the web
                                and API applications before saving provider
                                secrets. Both applications must use the same
                                key.
                            </p>
                        )}
                        <Tabs
                            value={providerTab}
                            onValueChange={setProviderTab}
                            className="gap-5"
                        >
                            <ViewTabsList
                                label="Notification providers"
                                items={channels.map((channel) => {
                                    const Icon = channelDetails[channel].icon;
                                    return {
                                        value: channel,
                                        label: channelDetails[channel].title,
                                        icon: (
                                            <Icon
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                        ),
                                    };
                                })}
                            />
                            {channels.map((channel) => {
                                const Icon = channelDetails[channel].icon;
                                return (
                                    <TabsContent
                                        key={channel}
                                        value={channel}
                                        keepMounted
                                        onInvalidCapture={() =>
                                            flushSync(() => {
                                                setTab("providers");
                                                setProviderTab(channel);
                                            })
                                        }
                                    >
                                        <Section
                                            title={
                                                channelDetails[channel].title
                                            }
                                            help={
                                                channel === "email"
                                                    ? "Deliver alerts and the monthly digest through Resend."
                                                    : channel === "push"
                                                      ? "Send encrypted browser notifications with VAPID."
                                                      : channel === "discord"
                                                        ? "Allow people to connect their own private Discord channel."
                                                        : "Send short text messages using your Twilio account."
                                            }
                                            actions={
                                                <Icon className="size-5 text-kumo-subtle" />
                                            }
                                        >
                                            <ToggleRow
                                                label={`Enable ${channel === "sms" ? "SMS" : channelDetails[channel].title.toLowerCase()}`}
                                                description={
                                                    channel === "sms"
                                                        ? "Twilio charges apply. People must choose SMS alerts and add their own mobile number."
                                                        : "Allow delivery to people who select this channel. Turning this off also cancels queued messages when processed."
                                                }
                                                checked={
                                                    settings[
                                                        `${channel}Enabled`
                                                    ]
                                                }
                                                onChange={(value) =>
                                                    setSettings({
                                                        ...settings,
                                                        [`${channel}Enabled`]:
                                                            value,
                                                    })
                                                }
                                            />
                                            {channel === "email" && (
                                                <>
                                                    <FormGrid>
                                                        <Field
                                                            label="Sender email"
                                                            type="email"
                                                            value={
                                                                settings.emailFrom
                                                            }
                                                            onChange={(e) =>
                                                                setSettings({
                                                                    ...settings,
                                                                    emailFrom:
                                                                        e.target
                                                                            .value,
                                                                })
                                                            }
                                                            hint="Use an address on a domain verified in Resend."
                                                        />
                                                        <Field
                                                            label="Resend API key"
                                                            type="password"
                                                            autoComplete="off"
                                                            value={resend}
                                                            onChange={(e) =>
                                                                setResend(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            placeholder={
                                                                state
                                                                    .credentials
                                                                    .resend
                                                                    ? "Configured — leave blank to keep"
                                                                    : "re_…"
                                                            }
                                                            disabled={
                                                                !state.encryptionReady
                                                            }
                                                            help="Saved keys are write-only. An existing RESEND_TOKEN environment variable is used when no key is saved here."
                                                        />
                                                    </FormGrid>
                                                    <OptionalFields
                                                        title="Remove saved email credentials"
                                                        description="Remove the stored key without exposing its value."
                                                    >
                                                        <ToggleRow
                                                            label="Remove saved Resend key"
                                                            description="The environment key, if configured, will still be available."
                                                            checked={
                                                                clearResend
                                                            }
                                                            onChange={
                                                                setClearResend
                                                            }
                                                        />
                                                    </OptionalFields>
                                                </>
                                            )}
                                            {channel === "push" && (
                                                <FormGrid>
                                                    <Field
                                                        label="Contact email (VAPID)"
                                                        value={
                                                            settings.vapidSubject
                                                        }
                                                        onChange={(e) =>
                                                            setSettings({
                                                                ...settings,
                                                                vapidSubject:
                                                                    e.target
                                                                        .value,
                                                            })
                                                        }
                                                        placeholder="mailto:admin@example.com"
                                                        hint="Push services use this to contact the application operator."
                                                    />
                                                    <div className="space-y-2">
                                                        <p className="font-medium text-sm">
                                                            Push signing keys
                                                        </p>
                                                        <p className="text-kumo-subtle text-sm leading-5">
                                                            {state.credentials
                                                                .push
                                                                ? "Keys are configured. Keeping the same pair preserves existing browser subscriptions."
                                                                : "Generate a signing pair once before enabling browser notifications. The private key stays encrypted on the server."}
                                                        </p>
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            disabled={
                                                                state
                                                                    .credentials
                                                                    .push ||
                                                                mutation.isPending ||
                                                                !state.encryptionReady
                                                            }
                                                            onClick={() =>
                                                                action(
                                                                    {
                                                                        action: "generate_push_keys",
                                                                    },
                                                                    "Push signing keys generated.",
                                                                )
                                                            }
                                                        >
                                                            {state.credentials
                                                                .push
                                                                ? "Keys configured"
                                                                : "Generate push keys"}
                                                        </Button>
                                                    </div>
                                                </FormGrid>
                                            )}
                                            {channel === "discord" && (
                                                <p className="text-kumo-subtle text-sm">
                                                    Each person saves a channel
                                                    webhook in their
                                                    notification settings.
                                                    Messages contain a generic
                                                    alert and a link to Stash.
                                                    Mentions are disabled and no
                                                    financial details are sent
                                                    to shared channels.
                                                </p>
                                            )}
                                            {channel === "sms" && (
                                                <>
                                                    <FormGrid>
                                                        <Field
                                                            label="Account SID"
                                                            value={
                                                                settings.twilioAccountSid
                                                            }
                                                            onChange={(e) =>
                                                                setSettings({
                                                                    ...settings,
                                                                    twilioAccountSid:
                                                                        e.target
                                                                            .value,
                                                                })
                                                            }
                                                            placeholder="AC…"
                                                        />
                                                        <Field
                                                            label="Sending number"
                                                            type="tel"
                                                            value={
                                                                settings.twilioFrom
                                                            }
                                                            onChange={(e) =>
                                                                setSettings({
                                                                    ...settings,
                                                                    twilioFrom:
                                                                        e.target
                                                                            .value,
                                                                })
                                                            }
                                                            placeholder="+61…"
                                                            hint="An SMS-capable number owned by your Twilio account."
                                                        />
                                                        <Field
                                                            label="Auth token"
                                                            type="password"
                                                            autoComplete="off"
                                                            value={twilio}
                                                            onChange={(e) =>
                                                                setTwilio(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            disabled={
                                                                !state.encryptionReady
                                                            }
                                                            placeholder={
                                                                state
                                                                    .credentials
                                                                    .twilio
                                                                    ? "Configured — leave blank to keep"
                                                                    : "Twilio auth token"
                                                            }
                                                        />
                                                    </FormGrid>
                                                    <OptionalFields
                                                        title="Remove saved SMS credentials"
                                                        description="Remove the stored token without exposing its value."
                                                    >
                                                        <ToggleRow
                                                            label="Remove saved Twilio token"
                                                            description="Turn off SMS before removing its credentials."
                                                            checked={
                                                                clearTwilio
                                                            }
                                                            onChange={
                                                                setClearTwilio
                                                            }
                                                        />
                                                    </OptionalFields>
                                                </>
                                            )}
                                        </Section>
                                    </TabsContent>
                                );
                            })}
                        </Tabs>
                        <p className="text-kumo-subtle text-sm">
                            Save provider settings first, then send a test to
                            your own saved destination from{" "}
                            <TextLink href="/settings/notifications">
                                your notifications
                            </TextLink>
                            .
                        </p>
                    </TabsContent>
                    {error && (
                        <p role="alert" className="text-red-600 text-sm">
                            {error}
                        </p>
                    )}
                    {notice && (
                        <p role="status" className="text-primary text-sm">
                            {notice}
                        </p>
                    )}
                    {(tab === "general" || tab === "providers") && (
                        <div className="flex justify-end">
                            <Button
                                variant="primary"
                                type="submit"
                                disabled={mutation.isPending}
                            >
                                {tab === "general"
                                    ? "Save application settings"
                                    : "Save provider settings"}
                            </Button>
                        </div>
                    )}
                </form>
                <TabsContent value="users">
                    <Section
                        title="People and permissions"
                        help="Every admin request checks the current role in the database. Role changes take effect without signing out. Stash protects the last administrator from being demoted."
                    >
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[600px] text-left text-sm">
                                <thead>
                                    <tr className="text-kumo-subtle text-sm">
                                        <th className="pb-3">Person</th>
                                        <th className="pb-3">Role</th>
                                        <th className="pb-3 text-right">
                                            Action
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {state.users.map((user) => (
                                        <tr
                                            key={user.id}
                                            className="border-kumo-line border-t"
                                        >
                                            <td className="py-4">
                                                <strong className="font-medium">
                                                    {user.name ?? user.username}
                                                </strong>
                                                <p className="mt-1 text-kumo-subtle text-sm">
                                                    {user.email}
                                                </p>
                                            </td>
                                            <td className="w-44 py-4">
                                                <SelectField
                                                    label={`Role for ${user.username}`}
                                                    value={
                                                        roles[user.id] ??
                                                        user.role
                                                    }
                                                    onValueChange={(value) =>
                                                        setRoles({
                                                            ...roles,
                                                            [user.id]: value as
                                                                | "admin"
                                                                | "user",
                                                        })
                                                    }
                                                >
                                                    <option value="user">
                                                        User
                                                    </option>
                                                    <option value="admin">
                                                        Admin
                                                    </option>
                                                </SelectField>
                                            </td>
                                            <td className="py-4 text-right">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    disabled={
                                                        mutation.isPending ||
                                                        !roles[user.id] ||
                                                        roles[user.id] ===
                                                            user.role
                                                    }
                                                    onClick={() =>
                                                        action(
                                                            {
                                                                action: "role",
                                                                userId: user.id,
                                                                role: roles[
                                                                    user.id
                                                                ],
                                                            },
                                                            "Role updated.",
                                                        )
                                                    }
                                                >
                                                    Update role
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="flex items-center justify-between text-kumo-subtle text-sm">
                            <span>
                                {state.userCount} people · Page {page}
                            </span>
                            <div className="flex gap-2">
                                <Button
                                    variant="ghost"
                                    disabled={page === 1}
                                    onClick={() => setPage(page - 1)}
                                >
                                    Previous
                                </Button>
                                <Button
                                    variant="ghost"
                                    disabled={page * 50 >= state.userCount}
                                    onClick={() => setPage(page + 1)}
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    </Section>
                </TabsContent>
                <TabsContent value="activity" className="space-y-6">
                    <Section
                        title="Notification processing"
                        help="Scheduled every five minutes by the API application. Each run processes a bounded batch. Self-hosted installations must configure the authenticated scheduler."
                    >
                        <div className="grid gap-4 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4 sm:grid-cols-3">
                            <div>
                                <p className="text-kumo-subtle text-sm">
                                    Last run
                                </p>
                                <p className="mt-1 font-medium">
                                    {state.job?.status === "never_run"
                                        ? "Waiting for scheduler"
                                        : state.job?.status === "running"
                                          ? "Processing"
                                          : state.job?.status === "failed"
                                            ? "Needs attention"
                                            : "Completed"}
                                </p>
                            </div>
                            <div>
                                <p className="text-kumo-subtle text-sm">
                                    Finished
                                </p>
                                <p className="mt-1 text-sm">
                                    {state.job?.last_finished_at
                                        ? new Date(
                                              state.job.last_finished_at,
                                          ).toLocaleString()
                                        : "No completed run yet"}
                                </p>
                            </div>
                            <div>
                                <p className="text-kumo-subtle text-sm">
                                    Messages processed · issues
                                </p>
                                <p className="mt-1 text-sm">
                                    {state.job?.processed ?? 0} ·{" "}
                                    {state.job?.failures ?? 0}
                                </p>
                            </div>
                        </div>
                        <p className="text-kumo-subtle text-sm">
                            Delivery attempts below show what actually ran.
                            Queued tests wait for the next run. Failed or
                            unconfirmed messages need attention; unconfirmed
                            sends are not automatically repeated.
                        </p>
                    </Section>
                    <Section
                        title="Recent deliveries"
                        help="Latest 50 attempts across the application. Message contents and recipients stay private."
                    >
                        <DeliveryHistory rows={state.history ?? []} />
                    </Section>
                    <Section
                        title="Settings activity"
                        help="Recent settings and role changes. Credentials are never written to this log."
                    >
                        <div className="divide-y divide-kumo-line">
                            {state.audit?.length ? (
                                state.audit.map((row) => (
                                    <div
                                        key={row.id}
                                        className="flex justify-between gap-4 py-3 text-sm"
                                    >
                                        <span>
                                            {row.action === "bootstrap_admin"
                                                ? "Initial administrator assigned"
                                                : row.action === "role"
                                                  ? "User role updated"
                                                  : "Application settings updated"}
                                        </span>
                                        <time className="text-kumo-subtle text-sm">
                                            {new Date(
                                                row.created_at,
                                            ).toLocaleString()}
                                        </time>
                                    </div>
                                ))
                            ) : (
                                <p className="text-kumo-subtle text-sm">
                                    No settings changes recorded yet.
                                </p>
                            )}
                        </div>
                    </Section>
                </TabsContent>
            </Tabs>
        </div>
    );
}
