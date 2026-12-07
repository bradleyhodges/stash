import dayjs from "@repo/dayjs";
import { Button } from "@repo/design-system/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowUpRight,
    IconBook,
    IconCheck,
    IconCloudKey,
    IconKey,
    IconRefresh,
} from "@tabler/icons-react";
import type { ReactElement } from "react";
import type { ProStatus } from "@/lib/instance-services/contracts";
import { issueMessage, serviceMessage } from "@/lib/instance-services/errors";
import { Status } from "../../../wealth/shared/status";
import { TextLink } from "../../../wealth/shared/text-link";
import { type ActivationFormProps, ProActivation } from "./activation";

const INSTANCES_URL = "https://usestash.net/account/instances";
const BILLING_URL = "https://usestash.net/account/billing";

const HELP_URL =
    "https://docs.usestash.net/operations/stash-pro#check-a-pending-or-interrupted-activation";

const STATES = {
    unconfigured: { label: "Not activated", tone: "neutral" },
    pending: { label: "Activation pending", tone: "warning" },
    active: { label: "Active", tone: "good" },
    issue: { label: "Needs attention", tone: "warning" },
} as const;

type StatusDate = { id: string; label: string; value: string | null };
type SummaryProps = {
    status: ProStatus;
    error?: Error | null;
    refreshing: boolean;
    busy: boolean;
    refresh: () => void;
    activate: ActivationFormProps["activate"];
};

/**
 * Shows the entitlement check state, subscription status and available activation or
 * recovery actions.
 *
 * @param props - The latest status, pending flags and entitlement actions.
 */
export const ProStatusSummary = ({
    status,
    error,
    refreshing,
    busy,
    refresh,
    activate,
}: SummaryProps): ReactElement => {
    const state = STATES[status.state];
    const trial = status.subscriptionStatus === "trialing";
    const isLicenseRevoked = status?.issue?.code === "license_revoked";
    const isExpiredLicense = status?.issue?.code === "invalid_license";
    const interrupted = status.state === "pending" || status.state === "issue";

    // Retain useful historical information without presenting it as a fresh check
    // Keep completed checks, scheduled retries and subscription dates individually labelled
    const dates: StatusDate[] = [
        { id: "checked", label: "Last checked", value: status.lastCheckedAt },
        { id: "retry", label: "Next service retry", value: status.retryAt },
        {
            id: "confirmed",
            label: isLicenseRevoked
                ? "Revoked after"
                : isExpiredLicense
                  ? "Expired after"
                  : "Last working",
            value: status.lastConfirmedAt,
        },
    ];

    return (
        <div className="space-y-4 text-base">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 font-figtree text-lg font-bold">
                    <IconCloudKey stroke={2} className="size-5.5" />
                    Instance licence
                </h3>

                {error ? (
                    <Status tone="warning" className="h-6 px-2.5">
                        Update failed
                    </Status>
                ) : (
                    <Status tone={state.tone} className="h-6 px-2.5">
                        {state.label}

                        {trial && " · Trial"}
                    </Status>
                )}
            </div>

            {error && (
                <p role="alert" className="text-sm font-medium text-red-800">
                    {serviceMessage(
                        error,
                        "Stash couldn't load the latest status.",
                    )}{" "}
                    Showing the last saved details.
                </p>
            )}

            {status.issue && (
                <p
                    role="status"
                    className="flex-wrap rounded-xl border border-solid border-[#f0dba3] bg-[#fff8e6] text-sm leading-4 text-[#5e3a00]"
                >
                    {isLicenseRevoked || isExpiredLicense ? (
                        <span className="block w-full p-4">
                            <span className="font-semibold">
                                {isLicenseRevoked
                                    ? `This instance's stored Pro license ${dates.find((date) => date.id === "confirmed")?.value ? `was revoked ${dayjs(dates.find((date) => date.id === "confirmed")?.value).fromNow()}` : "has been revoked"}.`
                                    : "Your Stash Pro subscription failed to renew."}
                            </span>{" "}
                            Remote services check your license on each request,
                            so reactivate to avoid interruptions.
                        </span>
                    ) : (
                        <span className="block w-full p-4">
                            {issueMessage(status.issue.code)}

                            {status.features.length > 0 &&
                                " Your last confirmed local features remain available."}
                        </span>
                    )}

                    {interrupted && (
                        <span className="mx-auto flex w-full flex-wrap items-center justify-center gap-1 border-t border-[#f0dba3]/50 px-4 py-2 text-xs">
                            Need help?
                            <TextLink
                                href={HELP_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex w-fit items-center justify-center gap-1 text-xs font-semibold text-amber-700"
                            >
                                <IconBook
                                    stroke={1.5}
                                    className="size-4 [shape-rendering:geometricPrecision] *:[path]:[vector-effect:non-scaling-stroke]"
                                />

                                <span>Troubleshoot licence issues</span>

                                <IconArrowUpRight
                                    className="size-4"
                                    stroke={2.5}
                                    aria-hidden="true"
                                />
                            </TextLink>
                        </span>
                    )}
                </p>
            )}

            {status.state === "pending" && (
                <p className="text-sm text-kumo-subtle">
                    Check the saved status before trying the same product key
                    again.
                </p>
            )}

            {status.state === "active" && !error && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-green-700">
                    <IconCheck stroke={2} className="size-4" />
                    This instance is connected to Stash Pro.
                </p>
            )}

            <dl className="space-y-2 text-sm">
                {dates.map(({ id, label, value }: StatusDate) =>
                    value ? (
                        isLicenseRevoked && id === "confirmed" ? null : (
                            <div
                                key={id}
                                className="flex flex-wrap justify-between gap-x-3 gap-y-1"
                            >
                                <dt className="text-muted-foreground">
                                    {label}
                                </dt>

                                <dd className="tabular-nums">
                                    {id === "checked" ||
                                    !dayjs(value).isBefore(
                                        dayjs().subtract(1, "month"),
                                    ) ? (
                                        <Timestamp value={value}>
                                            {dayjs(value).fromNow()}
                                        </Timestamp>
                                    ) : (
                                        <Timestamp
                                            value={value}
                                            preset="dateTime"
                                        />
                                    )}
                                </dd>
                            </div>
                        )
                    ) : null,
                )}
            </dl>

            <div className="flex flex-row items-center gap-2">
                <Button
                    variant={isLicenseRevoked ? "tertiary" : "primary"}
                    size="lg"
                    className={cn(
                        "justify-center",
                        isLicenseRevoked ? "w-1/3 px-0!" : "w-full",
                    )}
                    icon={<IconRefresh className="size-4" aria-hidden="true" />}
                    loading={refreshing}
                    disabled={busy}
                    onClick={refresh}
                >
                    {refreshing
                        ? "Checking…"
                        : isLicenseRevoked
                          ? "Re-check"
                          : "Check now"}
                </Button>

                {isLicenseRevoked && (
                    <ProActivation
                        trigger={
                            <Button
                                variant="primary"
                                size="lg"
                                disabled={busy}
                                className="w-2/3 justify-center font-semibold"
                                icon={
                                    <IconKey
                                        className="-ml-2 size-4"
                                        aria-hidden="true"
                                    />
                                }
                            >
                                Enter product key
                            </Button>
                        }
                        configured={false}
                        busy={busy}
                        activate={activate}
                    />
                )}
            </div>

            <TextLink
                href={isExpiredLicense ? BILLING_URL : INSTANCES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1"
            >
                <span>
                    Manage{" "}
                    {isExpiredLicense ? "subscription" : "registered instances"}
                </span>

                <IconArrowUpRight className="size-4" aria-hidden="true" />
            </TextLink>
        </div>
    );
};
