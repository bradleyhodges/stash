"use client";
import { TableCell, TableRow } from "@repo/design-system/components/table";
import { IconChevronDown } from "@tabler/icons-react";
import { useId, useState } from "react";
import type { IncomeReceipt, IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { AccountLabel } from "../../wealth/shared/account-label";
import { Status } from "../../wealth/shared/status";

import { ReceiptDetails } from "./receipt-details";

const labels = {
    automatic: "Automatically matched",
    manual: "Manually assigned",
    ambiguous: "Needs review",
    unassigned: "Unassigned",
    ignored: "Ignored",
    transfer: "Transfer",
} as const;

/** Keep the ledger compact; attribution actions and source details open in context. */
export function ReceiptRow({
    row,
    state,
}: {
    row: IncomeReceipt;
    state: IncomeState;
}) {
    const [expanded, setExpanded] = useState(false);
    const id = useId();
    return (
        <>
            <TableRow>
                <TableCell>
                    <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={expanded ? id : undefined}
                        onClick={() => setExpanded(!expanded)}
                        className="flex w-full items-center gap-2 rounded text-left focus-visible:outline-2 focus-visible:outline-primary"
                    >
                        <IconChevronDown
                            aria-hidden="true"
                            className={`size-4 shrink-0 text-kumo-subtle ${expanded ? "" : "-rotate-90"}`}
                        />
                        <span className="min-w-0">
                            <span className="block max-w-64 truncate font-medium">
                                {row.description || "Receipt"}
                            </span>
                            <span className="mt-1 block text-kumo-subtle text-sm">
                                {dateLabel(row.date.slice(0, 10))} ·{" "}
                                {row.source.provider === "bank" ? (
                                    <AccountLabel
                                        name={row.accountName}
                                        logo={row.accountLogo}
                                    />
                                ) : (
                                    row.accountName
                                )}
                            </span>
                        </span>
                    </button>
                </TableCell>
                <TableCell>
                    <div>
                        {row.targetName ??
                            (row.classification === "transfer"
                                ? "Internal transfer"
                                : row.classification === "ignored"
                                  ? "Excluded"
                                  : "No income source")}
                    </div>
                    <div className="mt-1">
                        <Status
                            tone={
                                row.classification === "ambiguous" ||
                                row.classification === "unassigned"
                                    ? "warning"
                                    : row.classification === "automatic" ||
                                        row.classification === "manual"
                                      ? "good"
                                      : "neutral"
                            }
                        >
                            {labels[row.classification]}
                        </Status>
                    </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                    {row.amount === null
                        ? "Unavailable"
                        : money(row.amount, row.currency)}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                    {row.net === null
                        ? "Unavailable"
                        : money(row.net, row.currency)}
                </TableCell>
            </TableRow>
            {expanded && (
                <TableRow
                    id={id}
                    className="bg-kumo-tint/20 hover:bg-kumo-tint/20"
                >
                    <TableCell colSpan={4} className="whitespace-normal p-5">
                        <ReceiptDetails row={row} state={state} />
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}
