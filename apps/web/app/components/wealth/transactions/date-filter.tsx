"use client";

import {
    filterDay,
    transactionDate,
    validFilterRange,
} from "@repo/database/transactions/filters";
import { Calendar } from "@repo/design-system/components/calendar";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import {
    getTimeZoneOffset,
    useTimeZone,
} from "@repo/design-system/components/time/timezone-provider";
import { Separator } from "@repo/design-system/components/ui/separator";
import { cn } from "@repo/design-system/lib/utils";
import { IconCalendar, IconCheck } from "@tabler/icons-react";
import { useMemo, useState } from "react";

import {
    type DateSelection,
    datePresets,
    inputInstant,
    presetRange,
    rangeInput,
    rangeLabel,
} from "@/lib/transactions/date-range";

import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";

const calendarDay = (value: string, timeZoneOffset: string) =>
    value
        ? new Date(`${filterDay(value)}T12:00:00${timeZoneOffset}`)
        : undefined;
const dayText = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function TransactionDateFilter({
    value,
    onApply,
}: {
    value: DateSelection;
    onApply: (value: DateSelection) => void;
}) {
    const { viewerZone } = useTimeZone();
    const timeZoneOffset = useMemo(() => {
        return getTimeZoneOffset(viewerZone);
    }, [viewerZone]);
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(value);
    const [month, setMonth] = useState(
        () => calendarDay(value.to, timeZoneOffset) ?? new Date(),
    );
    const valid =
        transactionDate.safeParse(draft.from).success &&
        transactionDate.safeParse(draft.to).success &&
        validFilterRange(draft);
    const apply = (next: DateSelection) => {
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
                        calendarDay(value.to || value.from, timeZoneOffset) ??
                            new Date(),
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
                                ? "bg-primary/5 text-primary! ring-primary/20"
                                : "bg-white font-medium!",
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
                        {viewerZone} ({timeZoneOffset})
                    </span>
                </div>

                <div className="grid w-full shrink-0 sm:grid-cols-[1fr_12rem]">
                    <div className="order-2 flex h-86 max-w-70 justify-center border-t sm:order-1 sm:border-t-0 sm:border-r">
                        <Calendar
                            mode="range"
                            month={month}
                            onMonthChange={setMonth}
                            selected={{
                                from: calendarDay(draft.from, timeZoneOffset),
                                to: calendarDay(draft.to, timeZoneOffset),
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
                                    setMonth(
                                        calendarDay(next.to, timeZoneOffset) ??
                                            new Date(),
                                    );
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
}
