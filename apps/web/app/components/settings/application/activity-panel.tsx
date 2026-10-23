import { Timestamp } from "@repo/design-system/components/time";
import type { AdminSettingsState } from "@repo/notifications/store";
import { Section, SectionContent } from "../../wealth/shared/section";
import { DeliveryHistory } from "../shared/delivery-history";
import type { ApplicationSections } from "./sections";

export function ActivityPanel({
    state,
    sections,
}: {
    state: AdminSettingsState;
    sections: Pick<ApplicationSections, "processing" | "deliveries" | "audit">;
}) {
    return (
        <>
            <Section>
                {sections.processing}
                <SectionContent>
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
                        Delivery attempts below show what actually ran. Queued
                        tests wait for the next run. Failed or unconfirmed
                        messages need attention; unconfirmed sends are not
                        automatically repeated.
                    </p>
                </SectionContent>
            </Section>
            <Section>
                {sections.deliveries}
                <SectionContent>
                    <DeliveryHistory rows={state.history ?? []} />
                </SectionContent>
            </Section>
            <Section>
                {sections.audit}
                <SectionContent>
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
                                    <Timestamp
                                        value={row.created_at}
                                        preset="dateTimeSeconds"
                                        className="text-kumo-subtle text-sm"
                                    />
                                </div>
                            ))
                        ) : (
                            <p className="text-kumo-subtle text-sm">
                                No settings changes recorded yet.
                            </p>
                        )}
                    </div>
                </SectionContent>
            </Section>
        </>
    );
}
