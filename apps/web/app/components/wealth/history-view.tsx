"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { useState } from "react";
import { useWealth } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { CollectionFooter } from "./collection-footer";
import { EmptyState, LoadState, Notice, Workspace } from "./workspace";

export function HistoryView() {
    const [page, setPage] = useState(1);
    const [view, setView] = useState<
        "valuations" | "liabilityPayments" | "snapshots"
    >("snapshots");
    const query = useWealth(page);
    const data = query.data;
    return (
        <Workspace
            refined
            title="History"
            description="A dated record of your net worth, valuations and repayments."
        >
            <div className="flex flex-wrap gap-2">
                {(
                    [
                        ["snapshots", "Net worth"],
                        ["valuations", "Asset values"],
                        ["liabilityPayments", "Repayments"],
                    ] as const
                ).map(([key, label]) => (
                    <Button
                        key={key}
                        variant={view === key ? "secondary" : "ghost"}
                        aria-pressed={view === key}
                        onClick={() => {
                            setView(key);
                            setPage(1);
                        }}
                    >
                        {label}
                    </Button>
                ))}
            </div>
            {!data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : !data[view].length ? (
                <EmptyState
                    title="No history yet"
                    description="Record a net worth snapshot, valuation or repayment to start building your history."
                />
            ) : (
                <>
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
                                        <TableCell>
                                            {dateLabel(row.date)}
                                        </TableCell>
                                        <TableCell>Net worth</TableCell>
                                        <TableCell>
                                            {money(
                                                row.assets +
                                                    row.super -
                                                    row.liabilities,
                                                row.currency,
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {row.incomplete
                                                ? "Incomplete balances"
                                                : "Recorded snapshot"}
                                            {row.excludedCurrencies.length >
                                                0 &&
                                                ` · Excludes ${row.excludedCurrencies.join(", ")}`}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            {view === "valuations" &&
                                data.valuations.map((row) => {
                                    return (
                                        <TableRow key={row.id}>
                                            <TableCell>
                                                {dateLabel(row.date)}
                                            </TableCell>
                                            <TableCell>
                                                {row.assetName}
                                            </TableCell>
                                            <TableCell>
                                                {money(row.value, row.currency)}
                                            </TableCell>
                                            <TableCell>
                                                {row.kind} valuation
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            {view === "liabilityPayments" &&
                                data.liabilityPayments.map((row) => {
                                    return (
                                        <TableRow key={row.id}>
                                            <TableCell>
                                                {dateLabel(row.date)}
                                            </TableCell>
                                            <TableCell>
                                                {row.liabilityName}
                                            </TableCell>
                                            <TableCell>
                                                {money(
                                                    row.principal +
                                                        row.interest +
                                                        row.fees,
                                                    row.currency,
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                Principal{" "}
                                                {row.principal.toLocaleString(
                                                    "en-AU",
                                                )}{" "}
                                                · Interest{" "}
                                                {row.interest.toLocaleString(
                                                    "en-AU",
                                                )}{" "}
                                                · Fees{" "}
                                                {row.fees.toLocaleString(
                                                    "en-AU",
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                        </TableBody>
                    </Table>
                    <CollectionFooter
                        {...data.pagination[view]}
                        onPage={setPage}
                    />
                    <Notice>
                        Historical entries remain when an asset or liability is
                        archived. A net worth snapshot captures the available
                        balances at the time it is recorded.
                    </Notice>
                </>
            )}
        </Workspace>
    );
}
