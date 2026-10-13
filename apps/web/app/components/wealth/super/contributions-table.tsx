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
import { AccountLabel } from "../shared/account-label";
import { CollectionFooter } from "../shared/collection-footer";
import { Section, SectionContent } from "../shared/section";

export function ContributionsTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["superContributions"];
    pagination: WealthState["pagination"]["superContributions"];
    onPage: (page: number) => void;
    header: ReactNode;
}) {
    return (
        <Section>
            {header}
            <SectionContent>
                {rows.length ? (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Account</TableHead>
                                <TableHead>Type</TableHead>
                                <TableHead>Gross contribution</TableHead>
                                <TableHead>Contributions tax</TableHead>
                                <TableHead>Net contribution</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((item) => (
                                <TableRow key={item.id}>
                                    <TableCell>
                                        {dateLabel(item.date)}
                                    </TableCell>
                                    <TableCell>
                                        <AccountLabel name={item.accountName} />
                                    </TableCell>
                                    <TableCell>
                                        {item.type.replaceAll("-", " ")}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {money(item.amount, item.currency)}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {money(item.tax, item.currency)}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {money(
                                            item.amount - item.tax,
                                            item.currency,
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <p className="py-6 text-kumo-subtle text-sm">
                        No contributions recorded yet.
                    </p>
                )}
                <CollectionFooter {...pagination} onPage={onPage} />
            </SectionContent>
        </Section>
    );
}
