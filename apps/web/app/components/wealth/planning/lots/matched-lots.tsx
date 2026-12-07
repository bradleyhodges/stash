import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { JSX, ReactNode } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import type { LotsScenarioState } from "./use-scenario";

export const MatchedLots = ({
    state,
    heading,
}: {
    state: LotsScenarioState;
    heading: ReactNode;
}): JSX.Element | null => {
    const { calculation } = state;
    if (!calculation?.result) return null;

    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>

            <SectionContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Sold</TableHead>

                            <TableHead>Acquired</TableHead>

                            <TableHead className="text-right">Units</TableHead>

                            <TableHead className="text-right">
                                Cost base
                            </TableHead>

                            <TableHead className="text-right">
                                Net proceeds
                            </TableHead>

                            <TableHead className="text-right">
                                Gain / loss
                            </TableHead>

                            <TableHead>Holding period</TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {calculation.result.sales.flatMap((sale) =>
                            sale.lots.map((lot) => (
                                <TableRow
                                    key={`${sale.tradeId}-${lot.acquisitionId}`}
                                >
                                    <TableCell>
                                        {dateLabel(sale.date)}
                                    </TableCell>

                                    <TableCell>
                                        {dateLabel(lot.acquired)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {lot.units}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(lot.costBase, sale.currency)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(lot.netProceeds, sale.currency)}
                                    </TableCell>

                                    <TableCell className="text-right tabular-nums">
                                        {money(lot.gain, sale.currency)}
                                    </TableCell>

                                    <TableCell>
                                        {lot.heldOverTwelveMonths
                                            ? "Over 12 months"
                                            : "12 months or less"}
                                    </TableCell>
                                </TableRow>
                            )),
                        )}
                    </TableBody>
                </Table>
            </SectionContent>
        </Section>
    );
};
