import { Badge } from "@repo/design-system/components/badge";
import { Timestamp } from "@repo/design-system/components/time";
import type { ReactElement } from "react";
import type { ProStatus } from "@/lib/instance-services/contracts";
import { issueMessage } from "@/lib/instance-services/errors";

const FEATURE_LABELS = {
    market_data: "Market data",
    remote_backups: "Remote backups",
    uptime_monitoring: "Uptime monitoring",
};

const PRO_STATUS_LABELS = {
    unconfigured: "Not activated",
    pending: "Activation pending",
    active: "Active",
    issue: "Needs attention",
};

export const ProStatusSummary = ({
    status,
}: {
    status: ProStatus;
}): ReactElement => {
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">Instance status</h2>

                <Badge variant="secondary">
                    {PRO_STATUS_LABELS[status.state]}
                </Badge>

                {status.subscriptionStatus === "trialing" && (
                    <Badge variant="secondary">Trial</Badge>
                )}
            </div>

            {status.issue && (
                <p role="status" className="text-sm text-kumo-subtle">
                    {issueMessage(status.issue.code)}{" "}
                    {status.features.length > 0 &&
                        "Your last confirmed features remain available. Remote services still check your license for each request."}
                </p>
            )}

            {status.features.length > 0 ? (
                <ul
                    aria-label="Confirmed Pro features"
                    className="flex flex-wrap gap-2"
                >
                    {status.features.map((feature) => (
                        <li key={feature}>
                            <Badge variant="outline">
                                {FEATURE_LABELS[feature]}
                            </Badge>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-sm text-kumo-subtle">
                    No Pro features have been confirmed for this instance yet.
                </p>
            )}

            <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
                {status.lastConfirmedAt && (
                    <div>
                        <dt className="text-kumo-subtle">Last confirmed</dt>

                        <dd>
                            <Timestamp
                                value={status.lastConfirmedAt}
                                preset="dateTime"
                            />
                        </dd>
                    </div>
                )}

                {status.lastCheckedAt && (
                    <div>
                        <dt className="text-kumo-subtle">Last checked</dt>

                        <dd>
                            <Timestamp
                                value={status.lastCheckedAt}
                                preset="dateTime"
                            />
                        </dd>
                    </div>
                )}

                {status.retryAt && (
                    <div>
                        <dt className="text-kumo-subtle">Next service retry</dt>

                        <dd>
                            <Timestamp
                                value={status.retryAt}
                                preset="dateTime"
                            />
                        </dd>
                    </div>
                )}
            </dl>
        </div>
    );
};
