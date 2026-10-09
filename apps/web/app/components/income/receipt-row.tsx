"use client";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { TableCell, TableRow } from "@repo/design-system/components/table";
import { IconChevronDown } from "@tabler/icons-react";
import { useId, useState } from "react";
import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeReceipt, IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { EntryDialog } from "../wealth/form";
import { Status } from "../wealth/workspace";
import { IncomeRuleForm, ReceiptAssignment } from "./rules";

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
    const save = useIncomeCommand();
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
                                {row.accountName}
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
                        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(250px,0.8fr)]">
                            <div className="min-w-0 space-y-3">
                                <p className="break-words font-medium">
                                    {row.description || "Receipt details"}
                                </p>
                                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                                    <div>
                                        <dt className="text-kumo-subtle">
                                            Fees
                                        </dt>
                                        <dd className="mt-1 tabular-nums">
                                            {row.fee === null
                                                ? "Not supplied"
                                                : money(row.fee, row.currency)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-kumo-subtle">
                                            Last observed
                                        </dt>
                                        <dd className="mt-1">
                                            {dateLabel(row.observedAt)}
                                        </dd>
                                    </div>
                                    {row.customerId && (
                                        <div>
                                            <dt className="text-kumo-subtle">
                                                Stripe customer
                                            </dt>
                                            <dd className="mt-1 break-all font-mono">
                                                {row.customerId}
                                            </dd>
                                        </div>
                                    )}
                                    <div>
                                        <dt className="text-kumo-subtle">
                                            Transaction reference
                                        </dt>
                                        <dd className="mt-1 break-all font-mono">
                                            {row.source.transactionId}
                                        </dd>
                                    </div>
                                </dl>
                                {Object.keys(row.metadata).length > 0 && (
                                    <Collapsible>
                                        <CollapsibleTrigger className="min-h-10 w-full cursor-pointer text-left text-kumo-link text-sm">
                                            Payment metadata
                                        </CollapsibleTrigger>
                                        <CollapsibleContent keepMounted>
                                            <dl className="mt-3 space-y-2 text-sm">
                                                {Object.entries(
                                                    row.metadata,
                                                ).map(([key, value]) => (
                                                    <div
                                                        key={key}
                                                        className="grid grid-cols-2 gap-3"
                                                    >
                                                        <dt className="break-words text-kumo-subtle">
                                                            {key}
                                                        </dt>
                                                        <dd className="break-words">
                                                            {value}
                                                        </dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        </CollapsibleContent>
                                    </Collapsible>
                                )}
                            </div>
                            <div className="space-y-3 border-kumo-line lg:border-l lg:pl-5">
                                <h3 className="font-medium">
                                    Connect this payment
                                </h3>
                                <p className="text-kumo-subtle text-sm leading-5">
                                    {row.classification === "ambiguous"
                                        ? "Several matching rules apply. Assign the correct source to resolve this receipt, or refine your rules for future payments."
                                        : "Assign an income source for this receipt, or create a rule to recognise similar payments automatically."}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    <ReceiptAssignment
                                        state={state}
                                        receipt={row}
                                    />
                                    <IncomeRuleForm
                                        state={state}
                                        receipt={row}
                                    />
                                    {["manual", "ignored", "transfer"].includes(
                                        row.classification,
                                    ) && (
                                        <EntryDialog
                                            title="Restore automatic matching"
                                            description="Remove your manual attribution so the current matching rules can apply again."
                                            trigger={
                                                <Button variant="ghost">
                                                    Reset assignment
                                                </Button>
                                            }
                                            onSubmit={(_, requestId) =>
                                                save({
                                                    action: "receipt.clear",
                                                    source: row.source,
                                                    requestId,
                                                })
                                            }
                                        >
                                            <p className="text-sm">
                                                {row.description}
                                            </p>
                                        </EntryDialog>
                                    )}
                                </div>
                            </div>
                        </div>
                    </TableCell>
                </TableRow>
            )}
        </>
    );
}
