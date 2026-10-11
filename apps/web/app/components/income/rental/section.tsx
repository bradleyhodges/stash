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
import { RentalForm } from "./rental-form";

export function RentalSection({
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
                <RentalForm state={state} />
            </SectionHeader>
            <SectionContent>
                {state.rentals.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Agreement</TableHead>
                                <TableHead>Property</TableHead>
                                <TableHead>Next due</TableHead>
                                <TableHead className="text-right">
                                    Expected rent
                                </TableHead>
                                <TableHead>
                                    <span className="sr-only">Actions</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {state.rentals.map((row) => (
                                <TableRow key={row.id}>
                                    <TableCell className="font-medium">
                                        {row.name}
                                    </TableCell>
                                    <TableCell>{row.propertyName}</TableCell>
                                    <TableCell>
                                        {dateLabel(row.nextDue)}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                        {money(row.amount, row.currency)} /{" "}
                                        {row.frequency}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex justify-end gap-1">
                                            <RentalForm
                                                state={state}
                                                rental={row}
                                            />
                                            <ArchiveIncome
                                                action="rental.archive"
                                                id={row.id}
                                                name={row.name}
                                            />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title="Keep rent connected to your property"
                        description="Add the agreement, payment frequency and expected amount, then match bank or Stripe receipts to it."
                    />
                )}
                {!state.properties.length && (
                    <TextLink href="/property">
                        Add a property to start tracking its rental income
                    </TextLink>
                )}
            </SectionContent>
        </Section>
    );
}
