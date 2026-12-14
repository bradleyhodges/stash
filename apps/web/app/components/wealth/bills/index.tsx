"use client";

import {
    calendarCoverage,
    planOccurrences,
} from "@repo/database/budget/schedule";
import type { PlanOccurrence } from "@repo/shared/budget/types";
import type { JSX } from "react";
import { type ReactNode, useState } from "react";
import { calendarWeek } from "@/lib/income/calendar";
import { useIncome } from "@/lib/income/client";
import { useSuggestions } from "@/lib/transactions/client";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { LoadState } from "../shared/load-state";
import { Metrics, MetricsItem, MetricsItemTitle } from "../shared/metrics";
import { Notice } from "../shared/notice";
import { TextLink } from "../shared/text-link";
import { BillsCalendar } from "./calendar";
import { BillsCashflowChart } from "./cashflow-chart";
import { BillsPaymentDialog } from "./payment-dialog";
import { BillsSuggestions } from "./suggestions";

const MONTH_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});

/**
 * Builds the visible bills month using the account's week preference and tracks the selected
 * occurrence.
 *
 * @param props - The heading for payment suggestions.
 */
export const BillsController = ({
    suggestionsHeading,
}: {
    suggestionsHeading: ReactNode;
}): JSX.Element => {
    const [offset, setOffset] = useState(0);
    const [selected, setSelected] = useState<PlanOccurrence | null>(null);
    const query = useBudgetPlan();
    const income = useIncome();
    const suggestions = useSuggestions();

    // Anchor the month in local calendar time so dates align with the displayed grid
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
    const year = start.getFullYear();
    const month = start.getMonth();
    const week = calendarWeek(
        income.data?.preferences.startOfWeek ?? 0,
        start.getDay(),
    );
    const days = new Date(year, month + 1, 0).getDate();

    // Use the same calendar month to identify bills for the visible days
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
    const from = `${prefix}-01`;
    const to = `${prefix}-${days}`;
    const calendarEntries = (query.data?.entries ?? []).filter(
        (entry) => entry.showInBillsCalendar !== false,
    );
    const occurrences = planOccurrences(calendarEntries, from, to);
    const title = MONTH_FORMATTER.format(new Date(Date.UTC(year, month, 1)));

    if (!query.data)
        return (
            <LoadState
                label="Loading bills and payments…"
                error={query.error}
                retry={() => void query.refetch()}
            >
                <div className="space-y-6">
                    <div skullet-block="" className="h-200 rounded-lg" />

                    <Metrics>
                        <MetricsItem className="col-span-2 space-y-3">
                            <MetricsItemTitle label="Monthly cash flow" />
                            <dd
                                skullet-block=""
                                className="h-56 rounded-lg sm:h-64"
                            />
                        </MetricsItem>
                    </Metrics>
                </div>
            </LoadState>
        );

    // Only warn about incomplete entries the user chose to show this month
    const missingSchedules = calendarCoverage(
        { ...query.data, entries: calendarEntries },
        from,
        to,
    ).length;
    const selectedEntry =
        selected &&
        query.data.entries.find((entry) => entry.id === selected.entry.id);

    return (
        <>
            {income.error && (
                <Notice>
                    Your calendar preference could not be loaded. The week is
                    shown from Monday until it becomes available.
                </Notice>
            )}

            {query.error && (
                <Notice>
                    The plan could not be refreshed. Dates below use the last
                    loaded plan.
                </Notice>
            )}

            {missingSchedules > 0 && (
                <Notice>
                    {missingSchedules}{" "}
                    {missingSchedules === 1
                        ? "payment schedule needs"
                        : "payment schedules need"}{" "}
                    a date or amount. Only dated payments appear here.{" "}
                    <TextLink href="/budget">
                        Review missing details in Budget
                    </TextLink>
                    .
                </Notice>
            )}

            <BillsCalendar
                title={title}
                week={week}
                start={start}
                occurrences={occurrences}
                onPrevious={() => setOffset((value) => value - 1)}
                onCurrent={() => setOffset(0)}
                onNext={() => setOffset((value) => value + 1)}
                onSelect={setSelected}
            />

            {selected && selectedEntry && (
                <BillsPaymentDialog
                    key={selected.id}
                    occurrence={selected}
                    entry={selectedEntry}
                    account={query.data.accounts.find(
                        (account) => account.id === selectedEntry.accountId,
                    )}
                    asOf={query.data.asOf}
                    editHref={`/budget?item=${encodeURIComponent(selectedEntry.id)}#items`}
                    onClose={() => setSelected(null)}
                />
            )}

            <BillsSuggestions
                query={suggestions}
                heading={suggestionsHeading}
            />

            <BillsCashflowChart
                entries={calendarEntries}
                asOf={query.data.asOf}
                currency={query.data.currency}
            />
        </>
    );
};
