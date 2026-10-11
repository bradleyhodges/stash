import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import { Metrics } from "../../shared/metrics";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import type { TaxScenarioState } from "./use-scenario";

export function TaxResults({
    state,
    heading,
}: {
    state: TaxScenarioState;
    heading: ReactNode;
}) {
    const { input, estimate, rows } = state;
    if (!estimate) return null;
    return (
        <>
            <Metrics
                items={[
                    {
                        label: "Annual take-home",
                        value: money(estimate.annualTakeHome),
                        detail: `AUD · ${input.year}`,
                    },
                    {
                        label: "Monthly average",
                        value: money(estimate.monthlyTakeHome),
                    },
                    {
                        label: "Tax, levy & HELP",
                        value: money(estimate.totalWithheldEstimate),
                    },
                    {
                        label: "Employer super",
                        value: money(estimate.employerSuper),
                        detail: "Additional to cash earnings · before fund tax",
                    },
                ]}
            />
            <Section>
                <SectionHeader>{heading}</SectionHeader>
                <SectionContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Annual calculation</TableHead>
                                <TableHead className="text-right">
                                    AUD
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map(([label, amount]) => (
                                <TableRow key={label}>
                                    <TableCell>{label}</TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {money(amount)}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </SectionContent>
            </Section>
        </>
    );
}
