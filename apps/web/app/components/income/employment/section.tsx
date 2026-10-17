import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactNode } from "react";
import type { IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { EmptyState } from "../../wealth/shared/empty-state";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { TextLink } from "../../wealth/shared/text-link";
import { ArchiveIncome } from "../shared/archive";
import { payFrequencyLabel } from "../shared/pay-frequency";
import { EmploymentForm } from "./employment-form";
import { EmployerLogo } from "./employer-logo";

export function EmploymentSection({
    state,
    heading,
}: {
    state: IncomeState;
    heading: ReactNode;
}) {
    return (
        <Section>
            <SectionHeader>
                {heading}
                <EmploymentForm state={state} />
            </SectionHeader>
            <SectionContent>
                {state.employments.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Employer</TableHead>
                                <TableHead>Pay cycle</TableHead>
                                <TableHead className="text-right">
                                    Annual salary
                                </TableHead>
                                <TableHead className="text-right">
                                    Take-home per cycle
                                </TableHead>
                                <TableHead>
                                    <span className="sr-only">Actions</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {state.employments.map((row) => (
                                <TableRow
                                    key={row.id}
                                    id={`employment-${row.id}`}
                                    tabIndex={-1}
                                    className="scroll-mt-6 target:bg-info-soft data-linked-record:bg-info-soft"
                                >
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <EmployerLogo
                                                id={row.employerId}
                                                domain={
                                                    row.employer?.domain ??
                                                    state.employers.find(
                                                        (employer) =>
                                                            employer.id ===
                                                            row.employerId,
                                                    )?.domain
                                                }
                                            />
                                            <div className="font-medium">
                                                {row.employerName ??
                                                    "Employer not set"}
                                            </div>
                                        </div>
                                        <div className="mt-1 text-kumo-subtle text-sm">
                                            Since {dateLabel(row.startDate)} ·{" "}
                                            {row.status.replaceAll("_", " ")}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        {payFrequencyLabel(row.payFrequency)}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {row.annualSalary === null
                                            ? "Not set"
                                            : money(
                                                  row.annualSalary,
                                                  row.currency,
                                              )}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {row.netPay === null
                                            ? "Not set"
                                            : money(row.netPay, row.currency)}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex justify-end gap-1">
                                            <EmploymentForm
                                                state={state}
                                                employment={row}
                                            />
                                            <ArchiveIncome
                                                action="employment.archive"
                                                id={row.id}
                                                name={
                                                    row.employerName ??
                                                    "Employment"
                                                }
                                            />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title="Add your first employer"
                        description="Record the pay cycle, salary and receiving account. Then add a matching rule so Stash can recognise salary deposits."
                    />
                )}
                <p className="mt-4 text-kumo-subtle text-sm">
                    Explore estimated take-home pay in{" "}
                    <TextLink href="/planning">Planning & tax</TextLink>.
                </p>
            </SectionContent>
        </Section>
    );
}
