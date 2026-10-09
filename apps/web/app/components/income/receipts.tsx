"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/ui/table";
import { useState } from "react";
import { useIncomeCommand, useIncomeReceipts } from "@/lib/income/client";
import type { IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { CollectionFooter } from "../wealth/collection-footer";
import { EntryDialog, Field, SelectField, today } from "../wealth/form";
import {
    EmptyState,
    LoadState,
    Notice,
    Section,
    Status,
} from "../wealth/workspace";
import { IncomeRuleForm, ReceiptAssignment } from "./rules";
export function Receipts({ state }: { state: IncomeState }) {
    const current = today();
    const [from, setFrom] = useState(`${current.slice(0, 7)}-01`);
    const [to, setTo] = useState(current);
    const [provider, setProvider] = useState<"bank" | "stripe">("bank");
    const [mode, setMode] = useState<"live" | "test">("live");
    const [page, setPage] = useState(1);
    const query = useIncomeReceipts(from, to, provider, page, mode);
    const save = useIncomeCommand();
    return (
        <Section
            title="Received payments"
            description="Compare actual receipts with your expected income. Provider totals are shown separately to avoid counting bank deposits and Stripe payouts twice."
        >
            {query.data && query.error && (
                <Notice>
                    The latest receipt refresh failed. Showing the last loaded
                    records.{" "}
                    <Button
                        variant="ghost"
                        onClick={() => void query.refetch()}
                    >
                        Retry
                    </Button>
                </Notice>
            )}
            <div className="mb-6 grid gap-4 sm:grid-cols-3">
                <SelectField
                    label="Provider"
                    value={provider}
                    onChange={(event) => {
                        setProvider(event.target.value as "bank" | "stripe");
                        setMode("live");
                        setPage(1);
                    }}
                >
                    <option value="bank">Bank feeds</option>
                    <option value="stripe">Stripe</option>
                </SelectField>
                <Field
                    label="From"
                    type="date"
                    required
                    value={from}
                    max={to}
                    onChange={(event) => {
                        setFrom(event.target.value);
                        setPage(1);
                    }}
                />
                <Field
                    label="To"
                    type="date"
                    required
                    value={to}
                    min={from}
                    onChange={(event) => {
                        setTo(event.target.value);
                        setPage(1);
                    }}
                />
            </div>
            {provider === "stripe" && (
                <div className="mb-6 max-w-xs">
                    <SelectField
                        label="Stripe mode"
                        value={mode}
                        onChange={(event) => {
                            setMode(event.target.value as "live" | "test");
                            setPage(1);
                        }}
                    >
                        <option value="live">Live payments</option>
                        <option value="test">Test payments</option>
                    </SelectField>
                    {mode === "test" && (
                        <p className="mt-2 text-kumo-subtle text-xs">
                            Test payments are simulated and excluded from live
                            income.
                        </p>
                    )}
                </div>
            )}
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.data.totals.map((total) => (
                        <div key={total.currency} className="mb-6 space-y-2">
                            <div className="grid grid-cols-2 gap-4 border-kumo-line border-y py-4 sm:grid-cols-4">
                                {[
                                    ["Receipts", total.received],
                                    ["Refunds & reversals", total.refunds],
                                    ["Fees", total.fees],
                                    ["Net receipts", total.net],
                                ].map(([label, value]) => (
                                    <div key={String(label)}>
                                        <div className="text-kumo-subtle text-xs">
                                            {label} · {total.currency}
                                        </div>
                                        <div className="mt-2 font-medium text-xl tabular-nums">
                                            {total.unavailable
                                                ? "Incomplete"
                                                : money(
                                                      Number(value),
                                                      total.currency,
                                                  )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <p className="text-kumo-subtle text-xs">
                                {total.count} receipts · {total.unassigned}{" "}
                                unassigned · {total.ambiguous} need review
                                {total.unavailable
                                    ? ` · ${total.unavailable} have an unavailable amount`
                                    : ""}
                                . Totals cover this date range, including
                                receipts awaiting attribution.
                            </p>
                        </div>
                    ))}
                    {query.data.receipts.length ? (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Receipt</TableHead>
                                    <TableHead>Income source</TableHead>
                                    <TableHead className="text-right">
                                        Gross
                                    </TableHead>
                                    <TableHead className="text-right">
                                        Fee
                                    </TableHead>
                                    <TableHead className="text-right">
                                        Net
                                    </TableHead>
                                    <TableHead>
                                        <span className="sr-only">Actions</span>
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {query.data.receipts.map((row) => (
                                    <TableRow
                                        key={`${row.source.provider}:${row.source.connectionId}:${row.source.provider === "bank" ? row.source.accountId : ""}:${row.source.transactionId}`}
                                    >
                                        <TableCell>
                                            <div
                                                className="max-w-64 truncate font-medium"
                                                title={row.description}
                                            >
                                                {row.description || "Receipt"}
                                            </div>
                                            <div className="mt-1 text-kumo-subtle text-xs">
                                                {dateLabel(
                                                    row.date.slice(0, 10),
                                                )}{" "}
                                                · {row.accountName}
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <div>
                                                {row.targetName ??
                                                    (row.classification ===
                                                    "ambiguous"
                                                        ? "Several rules match"
                                                        : row.classification ===
                                                            "transfer"
                                                          ? "Transfer"
                                                          : row.classification ===
                                                              "ignored"
                                                            ? "Ignored"
                                                            : "Not attributed")}
                                            </div>
                                            <div className="mt-1">
                                                <Status
                                                    tone={
                                                        row.classification ===
                                                        "ambiguous"
                                                            ? "warning"
                                                            : row.classification ===
                                                                    "automatic" ||
                                                                row.classification ===
                                                                    "manual"
                                                              ? "good"
                                                              : "neutral"
                                                    }
                                                >
                                                    {row.classification}
                                                </Status>
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.amount === null
                                                ? "Unavailable"
                                                : money(
                                                      row.amount,
                                                      row.currency,
                                                  )}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.fee === null
                                                ? "—"
                                                : money(row.fee, row.currency)}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.net === null
                                                ? "Unavailable"
                                                : money(row.net, row.currency)}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex justify-end gap-1">
                                                <ReceiptAssignment
                                                    state={state}
                                                    receipt={row}
                                                />
                                                <IncomeRuleForm
                                                    state={state}
                                                    receipt={row}
                                                />
                                                {[
                                                    "manual",
                                                    "ignored",
                                                    "transfer",
                                                ].includes(
                                                    row.classification,
                                                ) && (
                                                    <EntryDialog
                                                        title="Restore automatic matching"
                                                        description="Remove your manual attribution so the current matching rules can apply again."
                                                        trigger={
                                                            <Button variant="ghost">
                                                                Reset
                                                            </Button>
                                                        }
                                                        onSubmit={(
                                                            _,
                                                            requestId,
                                                        ) =>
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
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <EmptyState
                            title="No receipts in this period"
                            description={
                                provider === "stripe"
                                    ? mode === "test"
                                        ? "No cached test payments match these dates. Live payments are shown separately."
                                        : "Choose a different date range or check the import status in the Stripe section."
                                    : "Cached, settled deposits will appear here. Try a different date range or check your bank feed."
                            }
                        />
                    )}
                    <CollectionFooter
                        page={query.data.pagination.page}
                        total={query.data.pagination.total}
                        hasMore={query.data.pagination.hasMore}
                        onPage={setPage}
                    />
                </>
            )}
        </Section>
    );
}
