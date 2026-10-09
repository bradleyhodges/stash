"use client";
import {
    calendarCoverage,
    planOccurrences,
} from "@repo/database/budget/schedule";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useState } from "react";
import { calendarWeek } from "@/lib/income/calendar";
import { useIncome } from "@/lib/income/client";
import {
    useSuggestions,
    useTransactionCommand,
} from "@/lib/transactions/client";
import type { RecurringSuggestion } from "@/lib/transactions/types";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { dateLabel, money } from "@/lib/wealth/format";
import { BudgetDialog } from "./budget-view";
import { EntryDialog, today } from "./form";
import {
    EmptyState,
    LoadState,
    Metrics,
    Notice,
    Section,
    TextLink,
    Workspace,
} from "./workspace";

export function BillsView() {
    const [offset, setOffset] = useState(0);
    const query = useBudgetPlan();
    const income = useIncome();
    const suggestions = useSuggestions();
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
    const year = start.getFullYear();
    const month = start.getMonth();
    const week = calendarWeek(
        income.data?.preferences.startOfWeek ?? 0,
        start.getDay(),
    );
    const days = new Date(year, month + 1, 0).getDate();
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    const occurrences = planOccurrences(
        query.data?.entries ?? [],
        `${prefix}-01`,
        `${prefix}-${days}`,
    );
    const title = new Intl.DateTimeFormat("en-AU", {
        month: "long",
        year: "numeric",
    }).format(start);
    return (
        <Workspace refined title="Bills calendar" actions={<BudgetDialog />}>
            {!query.data ? (
                <LoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
                <>
                    {income.error && (
                        <Notice>
                            Your calendar preference could not be loaded. The
                            week is shown from Monday until it becomes
                            available.
                        </Notice>
                    )}
                    {query.error && (
                        <Notice>
                            The plan could not be refreshed. Dates below use the
                            last loaded plan.
                        </Notice>
                    )}
                    {calendarCoverage(
                        query.data,
                        `${prefix}-01`,
                        `${prefix}-${days}`,
                    ).length > 0 && (
                        <Notice>
                            {
                                calendarCoverage(
                                    query.data,
                                    `${prefix}-01`,
                                    `${prefix}-${days}`,
                                ).length
                            }{" "}
                            income or repayment schedules need a date or amount.
                            Calendar totals include only dated payments. Review
                            missing details in{" "}
                            <TextLink href="/budget">Budget</TextLink>.
                        </Notice>
                    )}
                    <Metrics
                        items={[
                            {
                                label: "Dated outgoings",
                                value: money(
                                    occurrences
                                        .filter(
                                            (row) =>
                                                row.entry.direction ===
                                                    "expense" &&
                                                row.entry.currency === "AUD",
                                        )
                                        .reduce(
                                            (sum, row) =>
                                                sum + row.entry.amount,
                                            0,
                                        ),
                                ),
                                detail: `${title} · AUD`,
                            },
                            {
                                label: "Dated income",
                                value: money(
                                    occurrences
                                        .filter(
                                            (row) =>
                                                row.entry.direction ===
                                                    "income" &&
                                                row.entry.currency === "AUD",
                                        )
                                        .reduce(
                                            (sum, row) =>
                                                sum + row.entry.amount,
                                            0,
                                        ),
                                ),
                                detail: `${title} · AUD`,
                            },
                            {
                                label: "Scheduled payments",
                                value: occurrences.length,
                                detail: "All currencies · linked sources and budget",
                                help: "Planned dates are not payment confirmations. The calendar brings together employment, rent, loan repayments and budget schedules. Totals include dated AUD payments only. Monthly budget averages can differ because the number of payments in a month varies.",
                            },
                        ]}
                    />
                    <Section
                        title={title}
                        actions={
                            <div className="flex items-center gap-1">
                                <Button
                                    variant="ghost"
                                    shape="square"
                                    aria-label="Previous month"
                                    icon={
                                        <IconChevronLeft className="size-4" />
                                    }
                                    onClick={() =>
                                        setOffset((value) => value - 1)
                                    }
                                />
                                <Button
                                    variant="secondary"
                                    onClick={() => setOffset(0)}
                                >
                                    This month
                                </Button>
                                <Button
                                    variant="ghost"
                                    shape="square"
                                    aria-label="Next month"
                                    icon={
                                        <IconChevronRight className="size-4" />
                                    }
                                    onClick={() =>
                                        setOffset((value) => value + 1)
                                    }
                                />
                            </div>
                        }
                    >
                        <div className="hidden md:block">
                            <div className="grid grid-cols-7 border-kumo-line border-b text-kumo-subtle text-sm">
                                {week.labels.map((day) => (
                                    <div key={day} className="p-3">
                                        {day}
                                    </div>
                                ))}
                            </div>
                            <div className="grid grid-cols-7">
                                {week.labels
                                    .slice(0, week.leadingDays)
                                    .map((weekday) => (
                                        <div
                                            key={weekday}
                                            className="min-h-28 border-kumo-line border-b bg-kumo-tint/20"
                                        />
                                    ))}
                                {Array.from({ length: days }, (_, i) => {
                                    const date = `${prefix}-${String(i + 1).padStart(2, "0")}`;
                                    return (
                                        <div
                                            key={date}
                                            className={`min-h-28 space-y-2 border-kumo-line border-r border-b p-3 ${date === today() ? "bg-primary/5" : ""}`}
                                        >
                                            <div
                                                aria-current={
                                                    date === today()
                                                        ? "date"
                                                        : undefined
                                                }
                                                className={`flex size-7 items-center justify-center rounded-full text-sm ${date === today() ? "bg-primary font-semibold text-white" : "text-kumo-subtle"}`}
                                            >
                                                {i + 1}
                                            </div>
                                            {occurrences
                                                .filter(
                                                    (row) => row.date === date,
                                                )
                                                .map((row) => (
                                                    <div
                                                        key={row.id}
                                                        className={`border-l-2 pl-2 text-sm leading-5 ${row.entry.direction === "income" ? "border-emerald-500" : "border-primary"}`}
                                                    >
                                                        <div
                                                            className="truncate font-medium"
                                                            title={
                                                                row.entry.name
                                                            }
                                                        >
                                                            <TextLink
                                                                href={
                                                                    row.entry
                                                                        .href
                                                                }
                                                            >
                                                                {row.entry.name}
                                                            </TextLink>
                                                        </div>
                                                        <div className="tabular-nums">
                                                            {row.entry
                                                                .direction ===
                                                            "income"
                                                                ? "+"
                                                                : ""}
                                                            {money(
                                                                row.entry
                                                                    .amount,
                                                                row.entry
                                                                    .currency,
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="md:hidden">
                            {occurrences.length ? (
                                occurrences.map((row) => (
                                    <div
                                        key={row.id}
                                        className="flex justify-between gap-3 border-kumo-line border-b py-3 text-sm"
                                    >
                                        <div>
                                            <div className="font-medium">
                                                <TextLink href={row.entry.href}>
                                                    {row.entry.name}
                                                </TextLink>
                                            </div>
                                            <div className="mt-1 text-kumo-subtle">
                                                {dateLabel(row.date)}
                                            </div>
                                        </div>
                                        <div className="tabular-nums">
                                            {row.entry.direction === "income"
                                                ? "+"
                                                : ""}
                                            {money(
                                                row.entry.amount,
                                                row.entry.currency,
                                            )}
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <EmptyState
                                    title="Nothing planned this month"
                                    description="Add a bill or accept a suggestion below to start your calendar."
                                />
                            )}
                        </div>
                    </Section>
                    <Section
                        title="Suggested regular payments"
                        help="Review the pattern before adding it. No money is moved and no bill is paid automatically."
                    >
                        {!suggestions.data ? (
                            <LoadState
                                error={suggestions.error}
                                retry={() => void suggestions.refetch()}
                            />
                        ) : (
                            <>
                                {suggestions.data.suggestions.length ? (
                                    <div className="divide-y divide-kumo-line">
                                        {suggestions.data.suggestions.map(
                                            (row) => (
                                                <div
                                                    key={row.key}
                                                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                                                >
                                                    <div>
                                                        <div className="font-medium text-sm">
                                                            {row.name}
                                                        </div>
                                                        <div className="mt-1 text-kumo-subtle text-sm">
                                                            {row.occurrences}{" "}
                                                            similar{" "}
                                                            {row.direction ===
                                                            "income"
                                                                ? "deposits"
                                                                : "payments"}{" "}
                                                            · {row.accountName}
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-4">
                                                        <div className="text-right text-sm tabular-nums">
                                                            {money(
                                                                row.amount,
                                                                row.currency,
                                                            )}{" "}
                                                            / {row.frequency}
                                                            <div className="mt-1 text-kumo-subtle text-sm">
                                                                Next estimated{" "}
                                                                {dateLabel(
                                                                    row.nextDue,
                                                                )}
                                                            </div>
                                                        </div>
                                                        <SuggestionDecision
                                                            suggestion={row}
                                                        />
                                                        <SuggestionDecision
                                                            suggestion={row}
                                                            dismiss
                                                        />
                                                    </div>
                                                </div>
                                            ),
                                        )}
                                    </div>
                                ) : (
                                    <EmptyState
                                        title="No new patterns to review"
                                        description="Suggestions appear after at least three settled payments with a consistent amount and schedule. Your accepted and dismissed suggestions stay out of this list."
                                    />
                                )}
                                <p className="text-kumo-subtle text-sm">
                                    Based on{" "}
                                    {suggestions.data.sampleSize.toLocaleString()}{" "}
                                    cached transactions
                                    {suggestions.data.limited
                                        ? " (scan limit reached)"
                                        : ""}
                                    . Transfers and pending payments are
                                    excluded.
                                </p>
                            </>
                        )}
                    </Section>
                </>
            )}
        </Workspace>
    );
}
function SuggestionDecision({
    suggestion,
    dismiss = false,
}: {
    suggestion: RecurringSuggestion;
    dismiss?: boolean;
}) {
    const save = useTransactionCommand();
    return (
        <EntryDialog
            title={dismiss ? "Dismiss suggestion" : "Add regular payment"}
            description={
                dismiss
                    ? "This payment pattern will no longer be suggested."
                    : "Add this pattern only if it is not already covered by employment, rental income, a loan repayment or another budget item. Review your connected plan first to avoid counting it twice."
            }
            submitLabel={dismiss ? "Dismiss" : "Add to calendar"}
            trigger={
                <Button variant={dismiss ? "ghost" : "secondary"}>
                    {dismiss ? "Dismiss" : "Review"}
                </Button>
            }
            onSubmit={() =>
                save({
                    action: dismiss ? "recurring.dismiss" : "recurring.accept",
                    key: suggestion.key,
                })
            }
        >
            <dl className="grid grid-cols-2 gap-3 text-sm">
                <dt>Payment</dt>
                <dd className="font-medium">{suggestion.name}</dd>
                <dt>Amount</dt>
                <dd>{money(suggestion.amount, suggestion.currency)}</dd>
                <dt>Frequency</dt>
                <dd>Every {suggestion.frequency}</dd>
                <dt>First observed</dt>
                <dd>{dateLabel(suggestion.firstDate)}</dd>
                <dt>Last observed</dt>
                <dd>{dateLabel(suggestion.lastDate)}</dd>
                <dt>Next estimated</dt>
                <dd>{dateLabel(suggestion.nextDue)}</dd>
                <dt>Evidence</dt>
                <dd>
                    {suggestion.occurrences} payments · {suggestion.confidence}{" "}
                    confidence
                </dd>
            </dl>
        </EntryDialog>
    );
}
