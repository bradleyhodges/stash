"use client";

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { IconChevronDown } from "@tabler/icons-react";
import { useId, useState } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import type { Snapshot } from "@/lib/wealth/types";
import { SnapshotBreakdown } from "./snapshot-breakdown";

function SnapshotRow({ snapshot }: { snapshot: Snapshot }) {
    const [expanded, setExpanded] = useState(false);
    const detailsId = useId();
    const monthly = snapshot.captureKind === "monthly";
    const hasDetails = monthly && snapshot.details?.version === 1;
    const totals = [
        ["Assets", snapshot.assets],
        ["Super", snapshot.super],
        ["Liabilities", snapshot.liabilities],
    ] as const;
    const qualification = [
        snapshot.incomplete ? "Incomplete balances" : null,
        snapshot.excludedCurrencies.length
            ? `Excludes ${snapshot.excludedCurrencies.join(", ")}`
            : null,
    ]
        .filter(Boolean)
        .join(" · ");

    return (
        <>
            <TableRow>
                <SnapshotCaptureLabel
                    snapshot={snapshot}
                    monthly={monthly}
                    hasDetails={hasDetails}
                    expanded={expanded}
                    detailsId={detailsId}
                    onToggle={() => setExpanded((value) => !value)}
                />
                <TableCell className="whitespace-normal text-right align-top tabular-nums">
                    <p className="whitespace-nowrap font-medium">
                        {money(
                            snapshot.assets +
                                snapshot.super -
                                snapshot.liabilities,
                            snapshot.currency,
                        )}
                    </p>
                    {qualification && (
                        <p className="mt-1 max-w-64 text-kumo-subtle text-xs">
                            {qualification}
                        </p>
                    )}
                    <dl className="mt-2 space-y-1 text-xs md:hidden">
                        {totals.map(([label, value]) => (
                            <div
                                key={label}
                                className="flex flex-wrap justify-end gap-x-2"
                            >
                                <dt className="text-kumo-subtle">{label}</dt>
                                <dd className="whitespace-nowrap">
                                    {money(value, snapshot.currency)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </TableCell>
                {totals.map(([label, value]) => (
                    <TableCell
                        key={label}
                        className="hidden text-right align-top tabular-nums md:table-cell"
                    >
                        {money(value, snapshot.currency)}
                    </TableCell>
                ))}
            </TableRow>
            {hasDetails && (
                <TableRow hidden={!expanded} className="hover:bg-transparent">
                    <TableCell
                        colSpan={5}
                        className="whitespace-normal p-4 sm:p-5"
                    >
                        <div id={detailsId}>
                            {expanded && snapshot.details && (
                                <SnapshotBreakdown
                                    details={snapshot.details}
                                    currency={snapshot.currency}
                                    capturedAt={snapshot.capturedAt}
                                />
                            )}
                        </div>
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}

export function SnapshotTable({ snapshots }: { snapshots: Snapshot[] }) {
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead scope="col">Date</TableHead>
                    <TableHead scope="col" className="text-right">
                        Net worth
                    </TableHead>
                    {["Assets", "Super", "Liabilities"].map((label) => (
                        <TableHead
                            key={label}
                            scope="col"
                            className="hidden text-right md:table-cell"
                        >
                            {label}
                        </TableHead>
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody>
                {snapshots.map((snapshot) => (
                    <SnapshotRow key={snapshot.id} snapshot={snapshot} />
                ))}
            </TableBody>
        </Table>
    );
}

function SnapshotCaptureLabel({
    snapshot,
    monthly,
    hasDetails,
    expanded,
    detailsId,
    onToggle,
}: {
    snapshot: Snapshot;
    monthly: boolean;
    hasDetails: boolean;
    expanded: boolean;
    detailsId: string;
    onToggle: () => void;
}) {
    return (
        <TableCell className="whitespace-normal align-top">
            <p>{dateLabel(snapshot.date)}</p>
            <p className="mt-1 text-kumo-subtle text-xs">
                {monthly
                    ? "Monthly snapshot"
                    : snapshot.captureKind === "daily"
                      ? "Daily total"
                      : "Recorded total"}
            </p>
            {hasDetails && (
                <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={detailsId}
                    aria-label={`${expanded ? "Hide" : "View"} monthly breakdown for ${dateLabel(snapshot.date)}`}
                    onClick={onToggle}
                    className="mt-1 flex min-h-10 items-center gap-1 rounded text-left font-medium text-kumo-link text-xs underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                >
                    {expanded ? "Hide breakdown" : "View breakdown"}
                    <IconChevronDown
                        aria-hidden="true"
                        className={`size-3.5 shrink-0 ${expanded ? "rotate-180" : ""}`}
                    />
                </button>
            )}
            {monthly && !hasDetails && (
                <p className="mt-1 text-kumo-subtle text-xs">
                    Breakdown not available
                </p>
            )}
        </TableCell>
    );
}
