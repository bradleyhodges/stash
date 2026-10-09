"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Table,
    TableBody,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import { useState } from "react";
import { useIncomeReceipts } from "@/lib/income/client";
import {
    filterReceipts,
    type ReceiptPeriod,
    type ReceiptReview,
    receiptKey,
    receiptPeriod,
} from "@/lib/income/receipt-view";
import { incomeReceiptQuerySchema } from "@/lib/income/schemas";
import type { IncomeState } from "@/lib/income/types";
import { dateLabel, money } from "@/lib/wealth/format";
import { CollectionFooter } from "../wealth/collection-footer";
import { Field, fieldText, SelectField, today } from "../wealth/form";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
} from "../wealth/workspace";
import { ReceiptRow } from "./receipt-row";

export function Receipts({ state }: { state: IncomeState }) {
    const current = today();
    const [period, setPeriod] = useState<ReceiptPeriod>("month");
    const [dates, setDates] = useState(() => receiptPeriod("month", current));
    const [dateError, setDateError] = useState<string | null>(null);
    const [provider, setProvider] = useState<"bank" | "stripe">("bank");
    const [mode, setMode] = useState<"live" | "test">("live");
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [review, setReview] = useState<ReceiptReview>("all");
    const query = useIncomeReceipts(dates.from, dates.to, provider, page, mode);
    const rows = filterReceipts(query.data?.receipts ?? [], search, review);
    const resetReview = () => {
        setSearch("");
        setReview("all");
    };
    return (
        <Section
            title="Received payments"
            description="Check incoming payments, resolve unmatched receipts and teach Stash what to recognise next."
            help="Bank and Stripe totals are separate so a Stripe payment and its bank payout are not counted twice. Net receipts include fees and reversals. These totals cover every receipt in the date range, including amounts not yet attributed to income."
        >
            {query.data && query.error && (
                <Notice>
                    The refresh failed. Showing the last loaded records.{" "}
                    <Button
                        variant="ghost"
                        onClick={() => void query.refetch()}
                    >
                        Retry
                    </Button>
                </Notice>
            )}
            <div className="grid items-end gap-3 sm:grid-cols-3">
                <SelectField
                    label="Payment source"
                    value={provider}
                    onChange={(event) => {
                        setProvider(event.target.value as typeof provider);
                        setMode("live");
                        setPage(1);
                        resetReview();
                    }}
                >
                    <option value="bank">Bank feeds</option>
                    <option value="stripe">Stripe</option>
                </SelectField>
                <SelectField
                    label="Period"
                    value={period}
                    onChange={(event) => {
                        const next = event.target.value as ReceiptPeriod;
                        setPeriod(next);
                        const nextDates =
                            next === "custom"
                                ? dates
                                : receiptPeriod(next, current);
                        setDates(nextDates);
                        setDateError(null);
                        setPage(1);
                        resetReview();
                    }}
                >
                    <option value="month">This month</option>
                    <option value="previous-month">Last month</option>
                    <option value="90-days">Last 90 days</option>
                    <option value="custom">Custom dates</option>
                </SelectField>
                {provider === "stripe" && (
                    <SelectField
                        label="Stripe mode"
                        value={mode}
                        onChange={(event) => {
                            setMode(event.target.value as typeof mode);
                            setPage(1);
                            resetReview();
                        }}
                        help="Live and test receipts are kept separate. Test receipts are simulated payments and do not contribute to live income."
                    >
                        <option value="live">Live payments</option>
                        <option value="test">Test payments</option>
                    </SelectField>
                )}
            </div>
            {period === "custom" && (
                <form
                    key={`${dates.from}:${dates.to}`}
                    className="space-y-2"
                    onChange={() => setDateError(null)}
                    onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        const nextDates = {
                            from: fieldText(form, "from"),
                            to: fieldText(form, "to"),
                        };
                        const parsed = incomeReceiptQuerySchema.safeParse({
                            view: "receipts",
                            ...nextDates,
                            provider,
                            mode,
                        });
                        if (!parsed.success) {
                            setDateError(
                                parsed.error.issues[0]?.message ??
                                    "Choose valid start and end dates.",
                            );
                            return;
                        }
                        setDateError(null);
                        setDates(nextDates);
                        setPage(1);
                        resetReview();
                    }}
                >
                    <div className="grid items-end gap-3 sm:max-w-2xl sm:grid-cols-[1fr_1fr_auto]">
                        <Field
                            label="From"
                            name="from"
                            type="date"
                            required
                            defaultValue={dates.from}
                        />
                        <Field
                            label="To"
                            name="to"
                            type="date"
                            required
                            defaultValue={dates.to}
                        />
                        <Button type="submit" variant="secondary">
                            Apply dates
                        </Button>
                    </div>
                    {dateError && (
                        <p role="alert" className="text-destructive text-sm">
                            {dateError}
                        </p>
                    )}
                </form>
            )}
            <p className="text-kumo-subtle text-xs">
                {dateLabel(dates.from)} – {dateLabel(dates.to)} ·{" "}
                {provider === "bank"
                    ? "Settled bank deposits"
                    : mode === "live"
                      ? "Live Stripe receipts"
                      : "Simulated Stripe receipts"}
            </p>
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {query.data.totals.map((total) => (
                        <div key={total.currency} className="space-y-3">
                            <Metrics
                                items={[
                                    {
                                        label: `Receipts · ${total.currency}`,
                                        value: total.unavailable
                                            ? "Incomplete"
                                            : money(
                                                  total.received,
                                                  total.currency,
                                              ),
                                    },
                                    {
                                        label: "Refunds & reversals",
                                        value: total.unavailable
                                            ? "Incomplete"
                                            : money(
                                                  total.refunds,
                                                  total.currency,
                                              ),
                                    },
                                    {
                                        label: "Fees",
                                        value: total.unavailable
                                            ? "Incomplete"
                                            : money(total.fees, total.currency),
                                    },
                                    {
                                        label: "Net receipts",
                                        value: total.unavailable
                                            ? "Incomplete"
                                            : money(total.net, total.currency),
                                        help: "The provider's net amount after fees, refunds and reversals. This is a receipt total, not taxable income or profit.",
                                    },
                                ]}
                            />
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-kumo-subtle text-xs">
                                <span>
                                    {total.count} receipts in this period
                                </span>
                                <span>{total.unassigned} unassigned</span>
                                <span>{total.ambiguous} need review</span>
                                {total.unavailable > 0 && (
                                    <span>
                                        {total.unavailable} unavailable amounts
                                    </span>
                                )}
                            </div>
                        </div>
                    ))}
                    {query.data.receipts.length > 0 && (
                        <>
                            <div className="grid items-end gap-3 border-kumo-line border-t pt-4 sm:grid-cols-[minmax(180px,1fr)_220px]">
                                <Field
                                    label="Search this page"
                                    type="search"
                                    placeholder="Description, account, source or customer…"
                                    value={search}
                                    onChange={(event) =>
                                        setSearch(event.target.value)
                                    }
                                />
                                <SelectField
                                    label="Attribution on this page"
                                    value={review}
                                    onChange={(event) =>
                                        setReview(
                                            event.target.value as ReceiptReview,
                                        )
                                    }
                                >
                                    <option value="all">All receipts</option>
                                    <option value="review">
                                        Unassigned or needs review
                                    </option>
                                    <option value="matched">
                                        Matched to income
                                    </option>
                                </SelectField>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-kumo-subtle text-xs">
                                <span role="status">
                                    {rows.length} of{" "}
                                    {query.data.receipts.length} receipts on
                                    this page · Expand a receipt to review it
                                </span>
                                {(search || review !== "all") && (
                                    <Button
                                        variant="ghost"
                                        onClick={resetReview}
                                    >
                                        Clear review filters
                                    </Button>
                                )}
                            </div>
                        </>
                    )}
                    {rows.length ? (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Receipt</TableHead>
                                    <TableHead>Income source</TableHead>
                                    <TableHead className="text-right">
                                        Gross
                                    </TableHead>
                                    <TableHead className="text-right">
                                        Net
                                    </TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows.map((row) => (
                                    <ReceiptRow
                                        key={receiptKey(row)}
                                        row={row}
                                        state={state}
                                    />
                                ))}
                            </TableBody>
                        </Table>
                    ) : (
                        <EmptyState
                            title={
                                query.data.receipts.length
                                    ? "No receipts match these review filters"
                                    : "No receipts in this period"
                            }
                            description={
                                query.data.receipts.length
                                    ? "Clear the page filters or move to another page. Period totals above are unchanged."
                                    : provider === "stripe"
                                      ? "Choose another period or check the import status in the Stripe tab."
                                      : "Settled bank deposits appear here after synchronisation. Try another period."
                            }
                            action={
                                query.data.receipts.length ? (
                                    <Button
                                        variant="secondary"
                                        onClick={resetReview}
                                    >
                                        Clear review filters
                                    </Button>
                                ) : undefined
                            }
                        />
                    )}
                    <CollectionFooter
                        {...query.data.pagination}
                        onPage={(next) => {
                            setPage(next);
                            resetReview();
                        }}
                    />
                </>
            )}
        </Section>
    );
}
