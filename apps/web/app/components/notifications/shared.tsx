"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import type { Channel } from "@repo/notifications/schemas";
import {
    IconBell,
    IconBrandDiscord,
    IconMail,
    IconMessage,
} from "@tabler/icons-react";
import { useId } from "react";
import { InfoPopover } from "../wealth/info-popover";

export const channelDetails = {
    email: {
        title: "Email",
        icon: IconMail,
        description: "Thoughtful updates in your inbox.",
    },
    push: {
        title: "Web push",
        icon: IconBell,
        description: "Timely alerts on the browsers you choose.",
    },
    discord: {
        title: "Discord",
        icon: IconBrandDiscord,
        description: "Updates in your own private channel.",
    },
    sms: {
        title: "SMS",
        icon: IconMessage,
        description: "Short alerts sent through Twilio.",
    },
} satisfies Record<
    Channel,
    { title: string; icon: typeof IconMail; description: string }
>;
export function ToggleRow({
    label,
    description,
    checked,
    onChange,
    disabled,
    help,
}: {
    label: string;
    description: string;
    checked: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
    help?: string;
}) {
    const checkboxId = useId();
    return (
        <div className="flex items-start justify-between gap-5 border-kumo-line border-b py-4 last:border-0">
            <div>
                <div className="flex items-center gap-1">
                    <label
                        htmlFor={checkboxId}
                        className="flex cursor-pointer items-start gap-3 font-medium text-sm"
                    >
                        <Checkbox
                            id={checkboxId}
                            checked={checked}
                            onCheckedChange={(checked) => onChange(checked)}
                            disabled={disabled}
                            className="mt-0.5 size-4"
                        />
                        <span>
                            {label}
                            <span className="mt-1 block max-w-xl font-normal text-kumo-subtle text-sm leading-5">
                                {description}
                            </span>
                        </span>
                    </label>
                    {help && <InfoPopover title={label}>{help}</InfoPopover>}
                </div>
            </div>
        </div>
    );
}
export function DeliveryHistory({
    rows,
}: {
    rows: {
        id: string;
        channel: string;
        event: string;
        status: string;
        error_code: string | null;
        created_at: string;
    }[];
}) {
    const labels: Record<string, string> = {
        accepted: "Accepted by provider",
        pending: "Queued",
        sending: "Sending",
        failed: "Needs attention",
        uncertain: "Delivery unconfirmed",
        cancelled: "Cancelled",
    };
    const reasons: Record<string, string> = {
        provider_credentials_rejected: "Check the provider credentials.",
        provider_request_rejected:
            "Provider rejected the request. Check the destination and provider settings.",
        provider_rate_limited:
            "Provider asked Stash to wait. A retry is scheduled.",
        provider_response_uncertain:
            "Provider response was inconclusive; this will not be resent automatically.",
        delivery_response_missing:
            "No confirmation received; this will not be resent automatically.",
        worker_interrupted:
            "Processing stopped before confirmation. Check the provider before sending another test.",
        device_expired: "This device subscription expired.",
        notifications_disabled: "Notifications were turned off before sending.",
        delivery_configuration_invalid:
            "Check provider settings and the encryption key.",
        email_address_missing: "Your account needs a valid email address.",
        phone_number_missing: "Your settings need a valid mobile number.",
        destination_invalid:
            "The notification destination could not be verified.",
    };
    return rows.length ? (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="text-kumo-subtle text-sm">
                    <tr>
                        <th className="pb-3 font-medium">Notification</th>
                        <th className="pb-3 font-medium">Channel</th>
                        <th className="pb-3 font-medium">Status</th>
                        <th className="pb-3 font-medium">Created</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="border-kumo-line border-t">
                            <td className="py-3 capitalize">
                                {row.event.replaceAll("_", " ")}
                            </td>
                            <td className="py-3 capitalize">{row.channel}</td>
                            <td className="max-w-xs py-3">
                                <span
                                    className={
                                        row.status === "failed" ||
                                        row.status === "uncertain"
                                            ? "text-amber-700 dark:text-amber-400"
                                            : ""
                                    }
                                >
                                    {labels[row.status] ?? row.status}
                                </span>
                                {row.error_code && (
                                    <p className="mt-1 text-kumo-subtle text-sm leading-5">
                                        {reasons[row.error_code] ??
                                            "Delivery needs attention."}
                                    </p>
                                )}
                            </td>
                            <td className="py-3 text-kumo-subtle text-sm">
                                {new Date(row.created_at).toLocaleString()}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    ) : (
        <p className="py-6 text-kumo-subtle text-sm">
            No notifications yet. Your delivery history will appear here.
        </p>
    );
}
