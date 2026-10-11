import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { dateLabel, money } from "@/lib/wealth/format";
import type { WealthState } from "@/lib/wealth/types";
import type { HistoryCollection } from "./types";

export function HistoryTable({
    data,
    view,
}: {
    data: Pick<WealthState, HistoryCollection>;
    view: HistoryCollection;
}) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Record</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Details</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {view === "snapshots" &&
                    data.snapshots.map((row) => (
                        <TableRow key={row.id}>
                            <TableCell>{dateLabel(row.date)}</TableCell>
                            <TableCell>Net worth</TableCell>
                            <TableCell>
                                {money(
                                    row.assets + row.super - row.liabilities,
                                    row.currency,
                                )}
                            </TableCell>
                            <TableCell>
                                {row.incomplete
                                    ? "Incomplete balances"
                                    : "Recorded snapshot"}
                                {row.excludedCurrencies.length > 0 &&
                                    ` · Excludes ${row.excludedCurrencies.join(", ")}`}
                            </TableCell>
                        </TableRow>
                    ))}
                {view === "valuations" &&
                    data.valuations.map((row) => {
                        return (
                            <TableRow key={row.id}>
                                <TableCell>{dateLabel(row.date)}</TableCell>
                                <TableCell>{row.assetName}</TableCell>
                                <TableCell>
                                    {money(row.value, row.currency)}
                                </TableCell>
                                <TableCell>{row.kind} valuation</TableCell>
                            </TableRow>
                        );
                    })}
                {view === "liabilityPayments" &&
                    data.liabilityPayments.map((row) => {
                        return (
                            <TableRow key={row.id}>
                                <TableCell>{dateLabel(row.date)}</TableCell>
                                <TableCell>{row.liabilityName}</TableCell>
                                <TableCell>
                                    {money(
                                        row.principal + row.interest + row.fees,
                                        row.currency,
                                    )}
                                </TableCell>
                                <TableCell>
                                    Principal{" "}
                                    {row.principal.toLocaleString("en-AU")} ·
                                    Interest{" "}
                                    {row.interest.toLocaleString("en-AU")} ·
                                    Fees {row.fees.toLocaleString("en-AU")}
                                </TableCell>
                            </TableRow>
                        );
                    })}
            </TableBody>
        </Table>
    );
}
