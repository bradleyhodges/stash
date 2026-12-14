/** biome-ignore-all lint/a11y/useFocusableInteractive: It doesn't make sense to have the rows focusable in a calendar context */
import type { planOccurrences } from "@repo/database/budget/schedule";
import dayjs from "@repo/dayjs";
import { Button } from "@repo/design-system/components/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import type { PlanOccurrence } from "@repo/shared/budget/types";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import cn from "cnfast";
import type { JSX } from "react";
import type { calendarWeek } from "@/lib/income/calendar";
import { dateLabel, money } from "@/lib/wealth/format";
import { today } from "../forms/values";
import { EmptyState } from "../shared/empty-state";

const VISIBLE_PAYMENTS = 4;

export const BillsCalendar = ({
    title,
    start,
    week,
    occurrences,
    onPrevious,
    onCurrent,
    onNext,
    onSelect,
}: {
    title: string;
    start: Date;
    week: ReturnType<typeof calendarWeek>;
    occurrences: ReturnType<typeof planOccurrences>;
    onPrevious: () => void;
    onCurrent: () => void;
    onNext: () => void;
    onSelect: (occurrence: PlanOccurrence) => void;
}): JSX.Element => {
    const currentDate = today();
    const firstOfMonth = dayjs(start).startOf("month");
    const daysInMonth = firstOfMonth.daysInMonth();
    const totalDays = Math.ceil((week.leadingDays + daysInMonth) / 7) * 7;
    const dates = Array.from({ length: totalDays }, (_, index) => {
        const offset = index - week.leadingDays;
        const date = firstOfMonth.add(offset, "day");
        const currentMonth = offset >= 0 && offset < daysInMonth;

        return {
            date,
            currentMonth: currentMonth,
            occurrences: currentMonth
                ? occurrences.filter(
                      (row) => row.date === date.format("YYYY-MM-DD"),
                  )
                : [],
        };
    });

    // Split the dates into arrays of 7 days
    const weeks = dates.reduce(
        (acc, date, index) => {
            const weekIndex = Math.floor(index / 7);
            if (!acc[weekIndex]) {
                acc[weekIndex] = [];
            }
            acc[weekIndex].push(date);
            return acc;
        },
        [] as (typeof dates)[],
    );

    return (
        <div className="overflow-hidden rounded-2xl border border-kumo-line p-0">
            <div
                className="flex flex-wrap items-center gap-2 pe-2"
                data-slot="calendar-header"
            >
                <div
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-4 px-2 py-2"
                    data-slot="calendar-nav"
                >
                    <Button
                        variant="ghost"
                        onClick={onCurrent}
                        className="h-8 min-h-0! items-center justify-center gap-1 rounded-lg px-3 py-0 text-base font-medium whitespace-nowrap transition-all"
                    >
                        Today
                    </Button>

                    <div className="flex min-w-0 flex-wrap items-center gap-1">
                        <div className="flex items-center gap-1">
                            <Button
                                variant="ghost"
                                shape="square"
                                aria-label="Previous month"
                                icon={<IconChevronLeft className="size-4" />}
                                className="size-7! min-h-0! rounded-md"
                                onClick={onPrevious}
                            />

                            <Button
                                variant="ghost"
                                shape="square"
                                aria-label="Next month"
                                icon={<IconChevronRight className="size-4" />}
                                className="size-7! min-h-0! rounded-md"
                                onClick={onNext}
                            />
                        </div>

                        <p
                            className="ms-3 min-w-0 truncate text-base font-semibold"
                            aria-live="polite"
                        >
                            {title}
                        </p>
                    </div>
                </div>
            </div>

            <div
                data-view="month"
                data-slot="calendar-content"
                className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col border-t border-kumo-line"
            >
                <div
                    className="hidden min-h-0 flex-1 flex-col md:flex"
                    role="grid"
                    aria-label={title}
                    data-slot="calendar-month"
                >
                    {/* Header */}
                    <div
                        role="row"
                        data-slot="calendar-month-header"
                        className="@container grid grid-cols-7 border-b border-kumo-line text-sm text-kumo-subtle"
                        style={{
                            gridTemplateColumns: `repeat(${week.labels.length}, minmax(0px, 1fr))`,
                        }}
                    >
                        {week.labels.map((day) => (
                            <div
                                key={day}
                                className="truncate px-2 py-1.5 font-medium text-muted-foreground"
                                role="columnheader"
                            >
                                {day}
                            </div>
                        ))}
                    </div>

                    {/* Body */}
                    <div
                        className="grid min-h-0 flex-1"
                        style={{
                            gridTemplateRows: `repeat(${Math.ceil(totalDays / 7)}, minmax(0px, 1fr))`,
                        }}
                        data-slot="calendar-month-body"
                    >
                        {/* Weeks */}
                        {weeks.map((week, _) => (
                            <div
                                key={week[0].date.format("YYYY-MM-DD")}
                                role="row"
                                data-slot="calendar-month-row"
                                className="relative grid min-h-0 border-b last:border-b-0"
                                style={{
                                    gridTemplateColumns: `repeat(${week.length}, minmax(0px, 1fr))`,
                                }}
                            >
                                {/* Days in week */}
                                {week.map((day) => (
                                    <div
                                        key={day.date.format("YYYY-MM-DD")}
                                        role="gridcell"
                                        data-slot="calendar-month-cell"
                                        data-outside={
                                            !day.currentMonth
                                                ? "true"
                                                : undefined
                                        }
                                        data-weekend={
                                            day.date.day() === 0 ||
                                            day.date.day() === 6
                                                ? "true"
                                                : undefined
                                        }
                                        aria-label={day.date.format(
                                            "dddd, MMMM D, YYYY",
                                        )}
                                        className={cn(
                                            "group/cell relative flex h-42 min-w-0 flex-col gap-2 overflow-hidden border-e border-b-2 border-b-transparent last:border-e-0",
                                            !day.currentMonth
                                                ? "bg-kumo-tint/40"
                                                : day.date.isSame(
                                                      currentDate,
                                                      "day",
                                                  ) &&
                                                      "border-b-primary bg-primary/3",
                                        )}
                                    >
                                        {/* Occurrences */}
                                        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden px-1 pt-1.5">
                                            {day.occurrences
                                                .slice(0, VISIBLE_PAYMENTS)
                                                .map((row) => (
                                                    <button
                                                        key={row.id}
                                                        type="button"
                                                        aria-haspopup="dialog"
                                                        aria-label={`View ${row.entry.name}, ${dateLabel(row.date)}`}
                                                        onClick={() =>
                                                            onSelect(row)
                                                        }
                                                        className={cn(
                                                            "@container relative flex min-h-0! w-full min-w-0 shrink-0 cursor-pointer touch-none items-center justify-between gap-1.5 overflow-hidden rounded-md px-1.75 py-1 text-start text-xs inset-ring transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                                                            row.entry
                                                                .direction ===
                                                                "income"
                                                                ? "bg-green-600/15 text-green-950 inset-ring-green-700/20 hover:bg-green-600/25 hover:inset-ring-green-700/30"
                                                                : "bg-blue-600/15 text-blue-950 inset-ring-blue-700/20 hover:bg-blue-600/25 hover:inset-ring-blue-700/30",
                                                        )}
                                                    >
                                                        <span
                                                            className="truncate font-semibold"
                                                            title={
                                                                row.entry.name
                                                            }
                                                        >
                                                            {row.entry.name}
                                                        </span>

                                                        <span className="shrink-0 font-flex font-medium opacity-50">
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
                                                        </span>
                                                    </button>
                                                ))}
                                        </div>

                                        {/* Keep the overflow action outside the clipped payment list */}
                                        <div className="flex items-center justify-end gap-1 px-2 pb-1.5">
                                            {day.occurrences.length >
                                                VISIBLE_PAYMENTS && (
                                                <MorePayments
                                                    payments={day.occurrences.slice(
                                                        VISIBLE_PAYMENTS,
                                                    )}
                                                    onSelect={onSelect}
                                                />
                                            )}

                                            <span
                                                data-slot="calendar-month-day-number"
                                                className={cn(
                                                    "flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                                                    !day.currentMonth
                                                        ? "text-muted-foreground"
                                                        : day.date.isSame(
                                                              currentDate,
                                                              "day",
                                                          ) &&
                                                              "bg-primary text-white",
                                                )}
                                            >
                                                {day.date.format("D")}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </div>

                <div className="md:hidden">
                    {occurrences.length ? (
                        occurrences.map((row) => (
                            <button
                                key={row.id}
                                type="button"
                                aria-haspopup="dialog"
                                aria-label={`View ${row.entry.name}, ${dateLabel(row.date)}`}
                                onClick={() => onSelect(row)}
                                className="flex min-h-11 w-full cursor-pointer justify-between gap-3 border-b border-kumo-line px-4 py-3 text-left text-sm hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                                <span className="min-w-0">
                                    <span className="block font-semibold wrap-break-word">
                                        {row.entry.name}
                                    </span>

                                    <span className="mt-1 block font-normal text-kumo-subtle">
                                        {dateLabel(row.date)}
                                    </span>
                                </span>

                                <span className="shrink-0 font-flex font-semibold">
                                    {row.entry.direction === "income"
                                        ? "+"
                                        : ""}

                                    {money(
                                        row.entry.amount,
                                        row.entry.currency,
                                    )}
                                </span>
                            </button>
                        ))
                    ) : (
                        <EmptyState
                            title="Nothing planned this month"
                            description="Add a bill or accept a suggestion below to start your calendar."
                        />
                    )}
                </div>
            </div>
        </div>
    );
};

/** Keep the monthly grid compact while allowing every payment to open its details. */
const MorePayments = ({
    payments,
    onSelect,
}: {
    payments: PlanOccurrence[];
    onSelect: (occurrence: PlanOccurrence) => void;
}): JSX.Element => (
    <DropdownMenu>
        <DropdownMenuTrigger
            className="mr-auto min-h-6 min-w-6 cursor-pointer truncate rounded-sm text-left text-xs text-kumo-link hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
            aria-label={`View ${payments.length} more ${payments.length === 1 ? "payment" : "payments"} on ${dateLabel(payments[0].date)}`}
        >
            +{payments.length} more
        </DropdownMenuTrigger>

        <DropdownMenuContent className="w-64">
            {payments.map((row) => (
                <DropdownMenuItem
                    key={row.id}
                    aria-haspopup="dialog"
                    className="justify-between"
                    onClick={() => onSelect(row)}
                >
                    <span className="min-w-0 wrap-anywhere">
                        {row.entry.name}
                    </span>

                    <span className="shrink-0 font-flex">
                        {row.entry.direction === "income" ? "+" : ""}
                        {money(row.entry.amount, row.entry.currency)}
                    </span>
                </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
    </DropdownMenu>
);
