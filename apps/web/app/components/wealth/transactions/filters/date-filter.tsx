"use client";

import {
    filterDay,
    transactionDate,
    validFilterRange,
} from "@repo/database/transactions/filters";
import { Button } from "@repo/design-system/components/button";
import { Calendar } from "@repo/design-system/components/calendar";
import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { Separator } from "@repo/design-system/components/ui/separator";
import { cn } from "@repo/design-system/lib/utils";
import { IconCalendar, IconCheck } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";
import { FormGrid } from "@/app/components/wealth/forms/form-layout";
import {
    type DateSelection,
    datePresets,
    inputInstant,
    presetRange,
    rangeInput,
    rangeLabel,
} from "@/lib/transactions/date-range";

/**
 * Keeps typed and calendar date edits in a draft until a valid range is applied.
 *
 * @param props - The applied date range and its update callback.
 */
export const TransactionDateFilter = ({
    value,
    onApply,
    className,
}: {
    value: DateSelection;
    onApply: (value: DateSelection) => void;
    className?: string;
}): JSX.Element => {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(value);
    const [month, setMonth] = useState(
        () => calendarDay(value.to) ?? calendarDay(new Date().toISOString()),
    );

    // Allow either boundary to be open while validating the dates that are present
    const valid =
        Boolean(draft.from || draft.to) &&
        (!draft.from || transactionDate.safeParse(draft.from).success) &&
        (!draft.to || transactionDate.safeParse(draft.to).success) &&
        validFilterRange(draft);

    /**
     * Commits the selected date range and dismisses the editor.
     *
     * @param next - The date bounds to apply.
     */
    const apply = (next: DateSelection): void => {
        onApply(next);
        setOpen(false);
    };

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                if (next) {
                    setDraft(value);
                    setMonth(
                        calendarDay(value.to || value.from) ??
                            calendarDay(new Date().toISOString()),
                    );
                }
                setOpen(next);
            }}
        >
            <PopoverTrigger
                render={
                    <Button
                        variant="secondary"
                        icon={
                            <IconCalendar
                                stroke={2}
                                className="size-4 opacity-60"
                            />
                        }
                        className={cn(
                            "min-w-0 text-base data-placeholder:text-muted-foreground",
                            rangeLabel(value) !== "All time"
                                ? "bg-primary/5 text-primary ring-primary/20"
                                : "bg-white font-medium",
                            className,
                        )}
                    />
                }
            >
                {rangeLabel(value)}
            </PopoverTrigger>

            <PopoverContent
                align="end"
                className="max-h-(--available-height) w-[min(29.5rem,calc(100vw-2rem))] gap-0 overflow-y-auto p-0"
            >
                <div className="flex items-center justify-between border-b px-4 py-3">
                    <PopoverTitle className="font-semibold">
                        Date range
                    </PopoverTitle>

                    <span className="text-xs text-muted-foreground">
                        Australia/Perth (UTC+08:00)
                    </span>
                </div>

                <div className="grid w-full shrink-0 sm:grid-cols-[1fr_12rem]">
                    <div className="order-2 flex h-86 max-w-70 justify-center border-t sm:order-1 sm:border-t-0 sm:border-r">
                        <Calendar
                            mode="range"
                            month={month}
                            onMonthChange={setMonth}
                            selected={{
                                from: calendarDay(draft.from),
                                to: calendarDay(draft.to),
                            }}
                            onSelect={(range) => {
                                setDraft({
                                    from: range?.from
                                        ? dayText(range.from)
                                        : "",
                                    to: range?.to ? dayText(range.to) : "",
                                });
                            }}
                            captionLayout="dropdown"
                            startMonth={new Date(2000, 0)}
                            endMonth={
                                new Date(new Date().getFullYear() + 1, 11)
                            }
                        />
                    </div>

                    <div
                        className="order-1 grid grid-cols-2 gap-1 p-1 sm:order-2 sm:flex sm:flex-col"
                        role="group"
                        aria-label="Preset date ranges"
                    >
                        <span
                            aria-hidden="true"
                            className="mb-0 w-full px-2 py-1 text-xs! font-medium text-muted-foreground data-[variant=label]:text-sm data-[variant=legend]:text-base"
                        >
                            Preset range
                        </span>

                        {datePresets.map((preset) => (
                            <Button
                                key={preset.id}
                                variant={
                                    draft.preset === preset.id
                                        ? "primary"
                                        : "ghost"
                                }
                                className="w-full justify-between"
                                aria-pressed={draft.preset === preset.id}
                                onClick={() => {
                                    const next = presetRange(preset.id);
                                    setDraft(next);
                                    setMonth(calendarDay(next.to));
                                }}
                            >
                                {preset.label}

                                {draft.preset === preset.id && (
                                    <IconCheck className="size-4" />
                                )}
                            </Button>
                        ))}

                        <Separator />

                        <Button
                            variant={
                                rangeLabel(value) === "All time" &&
                                !draft.preset
                                    ? "primary"
                                    : "ghost"
                            }
                            className="w-full justify-between"
                            onClick={() => apply({ from: "", to: "" })}
                        >
                            All time
                            {rangeLabel(value) === "All time" &&
                                !draft.preset && (
                                    <IconCheck className="size-4" />
                                )}
                        </Button>
                    </div>
                </div>

                <div className="flex flex-col gap-3 border-y p-4">
                    <FormGrid>
                        <Field
                            label="Start"
                            type="datetime-local"
                            value={rangeInput(draft.from)}
                            onChange={(event) =>
                                setDraft({
                                    from: inputInstant(event.target.value),
                                    to: draft.to,
                                })
                            }
                        />

                        <Field
                            label="End"
                            type="datetime-local"
                            value={rangeInput(draft.to, true)}
                            onChange={(event) =>
                                setDraft({
                                    from: draft.from,
                                    to: inputInstant(event.target.value),
                                })
                            }
                        />
                    </FormGrid>

                    {!valid && (
                        <p role="status" className="text-xs text-destructive">
                            Start date must be before the end date.
                        </p>
                    )}
                </div>

                <div className="flex justify-end p-3">
                    <div className="flex gap-2">
                        <Button
                            variant="secondary"
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>

                        <Button
                            variant="primary"
                            disabled={!valid}
                            onClick={() => apply(draft)}
                        >
                            Apply range
                        </Button>
                    </div>
                </div>
            </PopoverContent>
        </Popover>
    );
};

/** Day Picker consumes local date fields but transaction filters use Perth civil days. */
const calendarDay = (value: string): Date | undefined => {
    const day = value ? filterDay(value) : "";
    return day ? new Date(`${day}T12:00:00`) : undefined;
};

const dayText = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
