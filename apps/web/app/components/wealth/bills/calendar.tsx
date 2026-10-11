import type { planOccurrences } from "@repo/database/budget/schedule";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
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
import { TextLink } from "../shared/text-link";

export function BillsCalendar({
    title,
    prefix,
    days,
    week,
    occurrences,
    onPrevious,
    onCurrent,
    onNext,
}: {
    title: string;
    prefix: string;
    days: number;
    week: ReturnType<typeof calendarWeek>;
    occurrences: ReturnType<typeof planOccurrences>;
    onPrevious: () => void;
    onCurrent: () => void;
    onNext: () => void;
}) {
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
                                    className={`min-h-28 space-y-2 border-kumo-line border-r border-b p-3 ${date === currentDate ? "bg-primary/5" : ""}`}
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
                                            <div
                                                key={row.id}
                                                className={`border-l-2 pl-2 text-sm leading-5 ${row.entry.direction === "income" ? "border-emerald-500" : "border-primary"}`}
                                            >
                                                <div
                                                    className="truncate font-medium"
                                                    title={row.entry.name}
                                                >
                                                    <TextLink
                                                        href={row.entry.href}
                                                    >
                                                        {row.entry.name}
                                                    </TextLink>
                                                </div>
                                                <div className="tabular-nums">
                                                    {row.entry.direction ===
                                                    "income"
                                                        ? "+"
                                                        : ""}
                                                    {money(
                                                        row.entry.amount,
                                                        row.entry.currency,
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
            </SectionContent>
        </Section>
    );
}
