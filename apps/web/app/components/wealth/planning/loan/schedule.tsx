import { Button } from "@repo/design-system/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "../../shared/help-callout";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../shared/section";
import type { LoanScenarioState } from "./use-scenario";

export const LoanSchedule = ({
    state,
}: {
    state: LoanScenarioState;
}): JSX.Element | null => {
    const { result, activePage, totalPages, setPage, currency } = state;
    if (!result || result.schedule.length === 0) return null;

    return (
        <Section>
            <SectionHeader>
                <div className="flex items-center gap-0.5">
                    <SectionTitle>Repayment schedule</SectionTitle>

                    <HelpCallout>
                        <HelpCalloutTrigger aria-label="About repayment schedule" />

                        <HelpCalloutContent>
                            <HelpCalloutHeader>
                                <HelpCalloutTitle>
                                    Repayment schedule
                                </HelpCalloutTitle>

                                <HelpCalloutClose />
                            </HelpCalloutHeader>

                            <HelpCalloutDescription>{`Month ${result.schedule[(activePage - 1) * 12].month}–${result.schedule[Math.min(activePage * 12, result.schedule.length) - 1].month} of ${result.schedule.length}.`}</HelpCalloutDescription>
                        </HelpCalloutContent>
                    </HelpCallout>
                </div>
            </SectionHeader>

            <SectionContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Month</TableHead>

                            <TableHead className="text-right">
                                Payment
                            </TableHead>

                            <TableHead className="text-right">
                                Interest
                            </TableHead>

                            <TableHead className="text-right">Fees</TableHead>

                            <TableHead className="text-right">
                                Principal
                            </TableHead>

                            <TableHead className="text-right">
                                Balance
                            </TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {result.schedule
                            .slice((activePage - 1) * 12, activePage * 12)
                            .map((month) => (
                                <TableRow key={month.month}>
                                    <TableCell>{month.month}</TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(month.payment, currency)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(month.interest, currency)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(month.fees, currency)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(month.principal, currency)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(month.closingBalance, currency)}
                                    </TableCell>
                                </TableRow>
                            ))}
                    </TableBody>
                </Table>

                {totalPages > 1 && (
                    <nav
                        aria-label="Repayment schedule pages"
                        className="flex items-center justify-between gap-4"
                    >
                        <Button
                            variant="secondary"
                            disabled={activePage === 1}
                            onClick={() => setPage(activePage - 1)}
                        >
                            Previous
                        </Button>

                        <span className="text-sm text-kumo-subtle">
                            Page {activePage} of {totalPages}
                        </span>

                        <Button
                            variant="secondary"
                            disabled={activePage === totalPages}
                            onClick={() => setPage(activePage + 1)}
                        >
                            Next
                        </Button>
                    </nav>
                )}
            </SectionContent>
        </Section>
    );
};
