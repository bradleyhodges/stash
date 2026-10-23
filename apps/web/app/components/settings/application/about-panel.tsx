import type { InstanceConfigState } from "@repo/database/instance-config";
import { Timestamp } from "@repo/design-system/components/time";
import type { AdminSettingsState } from "@repo/notifications/store";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { DeliveryHistory } from "../shared/delivery-history";
import { SectionHeading } from "../shared/section-heading";
import type { ApplicationSections } from "./sections";
import { VersionStatus } from "./version-status";

export function AboutPanel({
    state,
    config,
}: {
    state: AdminSettingsState;
    config: InstanceConfigState;
}) {
    return (
        <Section>
            <SectionHeader>
                <SectionHeading
                    label="Application logs"
                    explanation="Server events from the application log file. New entries appear automatically while this tab is open."
                >
                    Application logs
                </SectionHeading>
            </SectionHeader>

            <SectionContent>
                <VersionStatus
                    enabled={config.values.is_version_check_enabled}
                />

                <div className="grid gap-4 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4 sm:grid-cols-3">
                    <div>
                        <p className="text-kumo-subtle text-sm">Last run</p>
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
                        <p className="text-kumo-subtle text-sm">Finished</p>
                        <p className="mt-1 text-sm">
                            {state.job?.last_finished_at ? (
                                <Timestamp
                                    value={state.job.last_finished_at}
                                    preset="dateTimeSeconds"
                                />
                            ) : (
                                "No completed run yet"
                            )}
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
                    Delivery attempts below show what actually ran. Queued tests
                    wait for the next run. Failed or unconfirmed messages need
                    attention; unconfirmed sends are not automatically repeated.
                </p>
            </SectionContent>
        </Section>
    );
}
