import { ScrollArea } from "@repo/design-system/components/scroll-area";
import { Timestamp } from "@repo/design-system/components/time";
import { cn } from "@repo/design-system/lib/utils";
import type { AdminSettingsState } from "@repo/notifications/store";
import type { ReactElement } from "react";
import { Section, SectionContent } from "../../wealth/shared/section";
import styles from "../../wealth/shared/workspace-motion.module.css";
import { DeliveryHistory } from "../shared/delivery-history";
import { ConfigSubsectionHeader } from "./config-section";
import type { ApplicationSections } from "./sections";

export const ActivityPanel = ({
    state,
    sections,
}: {
    state: AdminSettingsState;
    sections: Pick<ApplicationSections, "processing" | "deliveries" | "audit">;
}): ReactElement => {
    return (
        <>
            <div
                className={cn("mt-0! space-y-4 p-0!", styles.section)}
                data-slot="panel"
            >
                <ConfigSubsectionHeader title="Notification processing" />

                <div className="grid gap-4 rounded-lg border border-kumo-line bg-kumo-tint/30 p-4 sm:grid-cols-3">
                    <div>
                        <p className="text-sm text-kumo-subtle">Last run</p>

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
                        <p className="text-sm text-kumo-subtle">Finished</p>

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
                        <p className="text-sm text-kumo-subtle">
                            Messages processed · issues
                        </p>

                        <p className="mt-1 text-sm">
                            {state.job?.processed ?? 0} ·{" "}
                            {state.job?.failures ?? 0}
                        </p>
                    </div>
                </div>
            </div>

            <Section>
                {sections.deliveries}

                <SectionContent>
                    <DeliveryHistory rows={state.history ?? []} />
                </SectionContent>
            </Section>

            <div
                className={cn("mt-0! space-y-4 p-0!", styles.section)}
                data-slot="panel"
            >
                <ConfigSubsectionHeader title="Settings activity" />

                <SectionContent className="rounded-lg border border-kumo-line p-0!">
                    {state.audit?.length ? (
                        <ScrollArea className="h-72 w-full lg:h-96">
                            <div className="divide-y divide-kumo-line">
                                {state.audit.map((row) => (
                                    <div
                                        key={row.id}
                                        className="flex justify-between gap-4 py-3 pr-6 pl-4 text-sm"
                                    >
                                        <span>
                                            {row.action === "bootstrap_admin"
                                                ? "Initial administrator assigned"
                                                : row.action === "role"
                                                  ? "User role updated"
                                                  : row.action ===
                                                      "job_configure"
                                                    ? "Job schedule updated"
                                                    : row.action === "job_run"
                                                      ? "Job run requested"
                                                      : row.action ===
                                                          "job_cancel"
                                                        ? "Job cancellation requested"
                                                        : "Application settings updated"}
                                        </span>

                                        <Timestamp
                                            value={row.created_at}
                                            preset="dateTimeSeconds"
                                            showZone={false}
                                            className="font-mono text-sm text-kumo-subtle"
                                        />
                                    </div>
                                ))}
                            </div>
                        </ScrollArea>
                    ) : (
                        <p className="w-full py-10 text-center text-sm text-kumo-subtle">
                            No settings changes recorded yet.
                        </p>
                    )}
                </SectionContent>
            </div>
        </>
    );
};
