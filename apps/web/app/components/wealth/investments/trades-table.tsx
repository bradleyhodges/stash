import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import type { ReactNode } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";
import { CollectionFooter } from "../shared/collection-footer";
import { Section, SectionContent } from "../shared/section";

export function TradesTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["trades"];
    pagination: WealthState["pagination"]["trades"];
    onPage: (page: number) => void;
    header: ReactNode;
}) {
    return (
        <Section>
            {header}
            <SectionContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Holding</TableHead>
                            <TableHead>Side</TableHead>
                            <TableHead>Units</TableHead>
                            <TableHead>Price</TableHead>
                            <TableHead>Fees</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((trade) => {
                            return (
                                <TableRow key={trade.id}>
                                    <TableCell>
                                        {dateLabel(trade.date)}
                                    </TableCell>
                                    <TableCell>{trade.holdingName}</TableCell>
                                    <TableCell>
                                        {trade.side === "buy" ? "Buy" : "Sell"}
                                    </TableCell>
                                    <TableCell>
                                        {trade.units.toLocaleString("en-AU", {
                                            maximumFractionDigits: 8,
                                        })}
                                    </TableCell>
                                    <TableCell>
                                        {money(trade.price, trade.currency)}
                                    </TableCell>
                                    <TableCell>
                                        {money(trade.fees, trade.currency)}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
                {!rows.length && (
                    <p className="py-6 text-kumo-subtle text-sm">
                        No trades recorded.
                    </p>
                )}
                <CollectionFooter {...pagination} onPage={onPage} />
            </SectionContent>
        </Section>
    );
}
