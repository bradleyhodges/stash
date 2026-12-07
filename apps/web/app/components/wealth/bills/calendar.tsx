import type { planOccurrences } from "@repo/database/budget/schedule";
import { Button } from "@repo/design-system/components/button";
import type { PlanOccurrence } from "@repo/shared/budget/types";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import type { JSX } from "react";
import type { calendarWeek } from "@/lib/income/calendar";
import { dateLabel, money } from "@/lib/wealth/format";
import { today } from "../forms/values";
import { EmptyState } from "../shared/empty-state";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../shared/section";

export const BillsCalendar = ({
    title,
    prefix,
    days,
    week,
    occurrences,
    onPrevious,
    onCurrent,
    onNext,
    onSelect,
}: {
    title: string;
    prefix: string;
    days: number;
    week: ReturnType<typeof calendarWeek>;
    occurrences: ReturnType<typeof planOccurrences>;
    onPrevious: () => void;
    onCurrent: () => void;
    onNext: () => void;
    onSelect: (occurrence: PlanOccurrence) => void;
}): JSX.Element => {
    const currentDate = today();

    return (
        <Section>
            <SectionHeader>
                <SectionTitle>{title}</SectionTitle>

                <div className="flex items-center gap-1">
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label="Previous month"
                        icon={<IconChevronLeft className="size-4" />}
                        onClick={onPrevious}
                    />

                    <Button variant="secondary" onClick={onCurrent}>
                        This month
                    </Button>

                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label="Next month"
                        icon={<IconChevronRight className="size-4" />}
                        onClick={onNext}
                    />
                </div>
            </SectionHeader>

            <SectionContent>
                <div className="hidden md:block">
                    <div className="grid grid-cols-7 border-b border-kumo-line text-sm text-kumo-subtle">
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
                                    className="min-h-28 border-b border-kumo-line bg-kumo-tint/20"
                                />
                            ))}

                        {Array.from({ length: days }, (_, i) => {
                            const date = `${prefix}-${String(i + 1).padStart(2, "0")}`;

                            return (
                                <div
                                    key={date}
                                    className={`min-h-28 space-y-2 border-r border-b border-kumo-line p-3 ${date === currentDate ? "bg-primary/5" : ""}`}
                                >
                                    <div
                                        aria-current={
                                            date === currentDate
                                                ? "date"
                                                : undefined
                                        }
                                        className={`flex size-7 items-center justify-center rounded-full text-sm ${date === currentDate ? "bg-primary font-semibold text-white" : "text-kumo-subtle"}`}
                                    >
                                        {i + 1}
                                    </div>

                                    {occurrences
                                        .filter((row) => row.date === date)
                                        .map((row) => (
                                            <button
                                                key={row.id}
                                                type="button"
                                                aria-haspopup="dialog"
                                                aria-label={`View ${row.entry.name}, ${dateLabel(row.date)}`}
                                                onClick={() => onSelect(row)}
                                                className={`block min-h-11 w-full min-w-0 cursor-pointer border-l-2 pl-2 text-left text-sm hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${row.entry.direction === "income" ? "border-emerald-500" : "border-primary"}`}
                                            >
                                                <span
                                                    className="block truncate font-medium"
                                                    title={row.entry.name}
                                                >
                                                    {row.entry.name}
                                                </span>

                                                <span className="block tabular-nums">
                                                    {row.entry.direction ===
                                                    "income"
                                                        ? "+"
                                                        : ""}

                                                    {money(
                                                        row.entry.amount,
                                                        row.entry.currency,
                                                    )}
                                                </span>
                                            </button>
                                        ))}
                                </div>
                            );
                        })}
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
                                className="flex min-h-11 w-full cursor-pointer justify-between gap-3 border-b border-kumo-line py-3 text-left text-sm hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                                <span className="min-w-0">
                                    <span className="block font-medium wrap-break-word">
                                        {row.entry.name}
                                    </span>

                                    <span className="mt-1 block text-kumo-subtle">
                                        {dateLabel(row.date)}
                                    </span>
                                </span>

                                <span className="shrink-0 tabular-nums">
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
            </SectionContent>
        </Section>
    );
};
