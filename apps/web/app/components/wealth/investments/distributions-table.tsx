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

export function DistributionsTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["dividends"];
    pagination: WealthState["pagination"]["dividends"];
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
                            <TableHead>Payment date</TableHead>
                            <TableHead>Holding</TableHead>
                            <TableHead>Gross distribution</TableHead>
                            <TableHead>Withheld</TableHead>
                            <TableHead>Franking credits</TableHead>
                            <TableHead>Cash received</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((item) => {
                            const amount = (value: number) =>
                                money(value, item.currency);
                            return (
                                <TableRow key={item.id}>
                                    <TableCell>
                                        {dateLabel(item.date)}
                                    </TableCell>
                                    <TableCell>{item.holdingName}</TableCell>
                                    <TableCell>{amount(item.amount)}</TableCell>
                                    <TableCell>
                                        {amount(item.withheld)}
                                    </TableCell>
                                    <TableCell>
                                        {amount(item.franking)}
                                    </TableCell>
                                    <TableCell>
                                        {amount(item.amount - item.withheld)}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
                {!rows.length && (
                    <p className="py-6 text-kumo-subtle text-sm">
                        Record a distribution from the actions beside a holding.
                    </p>
                )}
                <CollectionFooter {...pagination} onPage={onPage} />
            </SectionContent>
        </Section>
    );
}
