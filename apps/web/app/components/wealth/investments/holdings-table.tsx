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
import { EmptyState } from "../shared/empty-state";
import { Section, SectionContent } from "../shared/section";
import { DividendDialog } from "./dividend-dialog";
import { PriceDialog } from "./price-dialog";
import { TradeDialog } from "./trade-dialog";

export function HoldingsTable({
    rows,
    pagination,
    onPage,
    header,
}: {
    rows: WealthState["holdings"];
    pagination: WealthState["pagination"]["holdings"];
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
                                <TableHead>Holding</TableHead>
                                <TableHead>Units</TableHead>
                                <TableHead>Recorded price</TableHead>
                                <TableHead>Market value</TableHead>
                                <TableHead>Price date</TableHead>
                                <TableHead>
                                    <span className="sr-only">Actions</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((holding) => (
                                <TableRow key={holding.id}>
                                    <TableCell>
                                        <div className="font-medium">
                                            {holding.symbol}
                                        </div>
                                        <p className="mt-1 text-kumo-subtle text-sm">
                                            {holding.name} · {holding.type}
                                        </p>
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {holding.units.toLocaleString("en-AU", {
                                            maximumFractionDigits: 8,
                                        })}
                                    </TableCell>
                                    <TableCell className="tabular-nums">
                                        {money(
                                            holding.currentPrice,
                                            holding.currency,
                                        )}
                                    </TableCell>
                                    <TableCell className="font-medium tabular-nums">
                                        {money(
                                            holding.currentPrice *
                                                holding.units,
                                            holding.currency,
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        {dateLabel(holding.priceDate)}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex justify-end gap-1">
                                            <TradeDialog holding={holding} />
                                            <PriceDialog holding={holding} />
                                            <DividendDialog holding={holding} />
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                ) : (
                    <EmptyState
                        title="Start with your first trade"
                        description="Record purchases and sales, including brokerage. Fractional units are supported, and holdings are calculated from your trade history."
                        action={<TradeDialog />}
                    />
                )}
                <CollectionFooter {...pagination} onPage={onPage} />
            </SectionContent>
        </Section>
    );
}
