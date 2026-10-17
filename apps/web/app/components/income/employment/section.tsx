import type { IncomeState } from "@/lib/income/types";
import { EmptyState } from "../../wealth/shared/empty-state";
import { Section, SectionContent } from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { EmploymentForm } from "./employment-form";
import { EmploymentRow } from "./employment-row";

export function EmploymentSection({ state }: { state: IncomeState }) {
    return (
        <section className="space-y-6">
            <div className="flex items-center justify-between gap-6">
                <h2 className="flex w-full items-center gap-2.5 font-bold text-[18px]! leading-tight tracking-tight">
                    <span>Your employment</span>
                </h2>

                <EmploymentForm state={state} />
            </div>

            <Section>
                <SectionContent className="border-t-0! p-0!">
                    {state.employments.length ? (
                        <div
                            data-slot="table"
                            className="m-0! w-full rounded-lg bg-kumo-tint/50 [--cols:var(--cols-narrow)] xl:[--cols:var(--cols-wide)]"
                            style={
                                {
                                    "--cols-wide":
                                        "minmax(220px,1.8fr) minmax(120px,200px) minmax(120px,180px) minmax(120px,200px) minmax(160px,200px) 45px",
                                    "--row-h": "3rem",
                                    "--cols-narrow": "minmax(0,1fr) auto",
                                } as React.CSSProperties
                            }
                        >
                            <div className="m-px grid w-full grid-cols-(--cols) items-center gap-2 px-4 py-2.5 font-semibold text-base text-kumo-subtle xl:gap-6">
                                <span>Employer</span>
                                <span>Status</span>
                                <span>Pay cycle</span>
                                <span>Annual salary</span>
                                <span>Take-home per cycle</span>
                                <span className="sr-only pr-5 text-right">
                                    Actions
                                </span>
                            </div>

                            <div className="w-full rounded-lg border border-kumo-line bg-kumo-base">
                                {state.employments.map((row) => (
                                    <EmploymentRow
                                        key={`employment-${row.id}`}
                                        employment={row}
                                        employer={state.employers.find(
                                            (employer) =>
                                                employer.id === row.employerId,
                                        )}
                                        state={state}
                                    />
                                ))}
                            </div>
                        </div>
                    ) : (
                        <EmptyState
                            title="Add your first employer"
                            description="Record the pay cycle, salary and receiving account. Then add a matching rule so Stash can recognise salary deposits."
                        />
                    )}
                </SectionContent>
            </Section>

            <p className="mt-4 text-kumo-subtle text-sm">
                Explore estimated take-home pay in{" "}
                <TextLink href="/planning">Planning & tax</TextLink>.
            </p>
        </section>
    );
}
