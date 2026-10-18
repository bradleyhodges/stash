"use client";
import type { ComponentProps } from "react";
import { DayButton, type RootProps } from "react-day-picker";
import { cn } from "../lib/utils";
import { buttonVariants } from "./button";
import {
    Calendar as BaseCalendar,
    type CalendarDayButton as BaseCalendarDayButton,
} from "./ui/calendar";
import { formatCalendarDay } from "./ui/calendar-day";

export type CalendarProps = ComponentProps<typeof BaseCalendar>;

/** Preserve upstream styling while keeping range overlays behind interactive days. */
export function Calendar({
    classNames,
    components,
    ...props
}: ComponentProps<typeof BaseCalendar>) {
    return (
        <BaseCalendar
            {...props}
            classNames={{
                range_start: "relative rounded-l-(--cell-radius) bg-muted",
                range_end: "relative rounded-r-(--cell-radius) bg-muted",
                ...classNames,
            }}
            components={{
                Root: CalendarRoot,
                DayButton: CalendarDayButton,
                ...components,
            }}
        />
    );
}

// Stable component identity preserves focused elements during controlled selection updates.
function CalendarRoot({ rootRef, ...props }: RootProps) {
    return <div data-slot="calendar" ref={rootRef} {...props} />;
}

/** Keep DayPicker's native focus management when styling its interactive day. */
export function CalendarDayButton({
    className,
    locale: _locale,
    day,
    modifiers,
    ...props
}: ComponentProps<typeof BaseCalendarDayButton>) {
    return (
        <DayButton
            {...props}
            day={day}
            modifiers={modifiers}
            data-day={formatCalendarDay(day.date)}
            data-haptic="light"
            data-selected-single={
                modifiers.selected &&
                !modifiers.range_start &&
                !modifiers.range_end &&
                !modifiers.range_middle
            }
            data-range-start={modifiers.range_start}
            data-range-end={modifiers.range_end}
            data-range-middle={modifiers.range_middle}
            className={cn(
                buttonVariants({ variant: "ghost", size: "icon" }),
                "relative flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 border-0 font-normal normal-nums leading-none data-[range-end=true]:rounded-(--cell-radius) data-[range-middle=true]:rounded-none data-[range-start=true]:rounded-(--cell-radius) data-[range-end=true]:bg-primary data-[range-middle=true]:bg-muted data-[range-start=true]:bg-primary data-[selected-single=true]:bg-primary data-[range-end=true]:text-primary-foreground data-[range-middle=true]:text-foreground data-[range-start=true]:text-primary-foreground data-[selected-single=true]:text-primary-foreground [&>span]:text-xs [&>span]:opacity-70",
                className,
            )}
        />
    );
}
