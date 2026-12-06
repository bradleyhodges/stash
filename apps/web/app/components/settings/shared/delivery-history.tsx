import { Timestamp } from "@repo/design-system/components/time";
import type { ReactElement } from "react";

const DELIVERY_STATUS_LABELS: Record<string, string> = {
    accepted: "Accepted by provider",
    pending: "Queued",
    sending: "Sending",
    failed: "Needs attention",
    uncertain: "Delivery unconfirmed",
    cancelled: "Cancelled",
};

const DELIVERY_REASON_LABELS: Record<string, string> = {
    provider_credentials_rejected: "Check the provider credentials.",
    provider_request_rejected:
        "Provider rejected the request. Check the destination and provider settings.",
    provider_rate_limited:
        "Provider asked Stash to wait. A retry is scheduled.",
    provider_response_uncertain:
        "Provider response was inconclusive; this will not be resent automatically.",
    delivery_response_missing:
        "No confirmation received; this will not be resent automatically.",
    provider_tls_failed:
        "Stash could not confirm a secure connection. Check this server's trusted certificates and TLS proxy settings.",
    worker_interrupted:
        "Processing stopped before confirmation. Check the provider before sending another test.",
    device_expired: "This device subscription expired.",
    notifications_disabled: "Notifications were turned off before sending.",
    delivery_configuration_invalid:
        "Check provider settings and the encryption key.",
    email_address_missing: "Your account needs a valid email address.",
    phone_number_missing: "Your settings need a valid mobile number.",
    destination_invalid: "The notification destination could not be verified.",
};

interface DeliveryRow {
    id: string;
    channel: string;
    event: string;
    status: string;
    error_code: string | null;
    created_at: string;
}

export const DeliveryHistory = ({
    rows,
}: {
    rows: DeliveryRow[];
}): ReactElement => {
    return rows.length ? (
        <div className="overflow-x-auto">
            <table className="w-full min-w-135 text-left text-sm">
                <thead className="text-sm text-kumo-subtle">
                    <tr>
                        <th className="pb-3 font-medium">Notification</th>

                        <th className="pb-3 font-medium">Channel</th>

                        <th className="pb-3 font-medium">Status</th>

                        <th className="pb-3 font-medium">Created</th>
                    </tr>
                </thead>

                <tbody>
                    {rows.map((row) => (
                        <tr key={row.id} className="border-t border-kumo-line">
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
                                    {DELIVERY_STATUS_LABELS[row.status] ??
                                        row.status}
                                </span>

                                {row.error_code && (
                                    <p className="mt-1 text-sm leading-5 text-kumo-subtle">
                                        {DELIVERY_REASON_LABELS[
                                            row.error_code
                                        ] ?? "Delivery needs attention."}
                                    </p>
                                )}
                            </td>

                            <td className="py-3 text-sm text-kumo-subtle">
                                <Timestamp
                                    value={row.created_at}
                                    preset="dateTimeSeconds"
                                />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    ) : (
        <p className="py-6 text-sm text-kumo-subtle">
            No notifications yet. Your delivery history will appear here.
        </p>
    );
};
