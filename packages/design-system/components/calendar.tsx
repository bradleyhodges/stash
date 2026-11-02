"use client";
import {
    IconChevronDown,
    IconChevronLeft,
    IconChevronRight,
} from "@tabler/icons-react";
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
                button_previous: cn(
                    "inline-flex size-9 items-center justify-center gap-2 rounded-md p-0 text-sm font-medium whitespace-nowrap text-muted-foreground/80 transition-all outline-none hover:bg-accent hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
                    classNames?.button_previous,
                ),
                button_next: cn(
                    "inline-flex size-9 items-center justify-center gap-2 rounded-md p-0 text-sm font-medium whitespace-nowrap text-muted-foreground/80 transition-all outline-none hover:bg-accent hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
                    classNames?.button_next,
                ),
                caption_label: cn(
                    "flex cursor-pointer flex-row items-center justify-center gap-1 text-sm font-medium",
                    classNames?.caption_label,
                ),
                day: cn("group size-9 px-0 py-px text-sm", classNames?.day),
                day_button: cn(
                    "relative flex size-9 items-center justify-center rounded-md p-0 whitespace-nowrap text-foreground outline-none group-data-outside:text-foreground/30 group-data-selected:bg-primary group-data-selected:text-primary-foreground group-data-selected:group-data-outside:text-primary-foreground group-data-disabled:pointer-events-none group-data-disabled:text-foreground/30 group-data-disabled:line-through group-[.range-end:not(.range-start)]:rounded-s-none group-[.range-middle]:rounded-none group-[.range-middle]:group-data-selected:bg-accent group-[.range-middle]:group-data-selected:text-foreground group-[.range-start:not(.range-end)]:rounded-e-none group-[[data-selected]:not(.range-middle)]:[transition-property:color,background-color,border-radius,box-shadow] group-[[data-selected]:not(.range-middle)]:duration-150 hover:not-in-data-selected:bg-accent hover:not-in-data-selected:text-foreground focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    classNames?.day_button,
                ),
                hidden: cn("invisible", classNames?.hidden),
                month: cn("w-full", classNames?.month),
                month_caption: cn(
                    "relative z-20 mx-10 mb-1 flex h-9 items-center justify-center",
                    classNames?.month_caption,
                ),
                months: cn(
                    "relative flex flex-col gap-4 sm:flex-row",
                    classNames?.months,
                ),
                nav: cn(
                    "absolute top-0 z-10 flex w-full justify-between",
                    classNames?.nav,
                ),
                outside: cn(
                    "text-muted-foreground data-selected:bg-accent/50 data-selected:text-muted-foreground",
                    classNames?.outside,
                ),
                range_middle: cn("range-middle", classNames?.range_middle),
                range_start: cn(
                    "range-start relative rounded-l-(--cell-radius)! bg-muted",
                    classNames?.range_start,
                ),
                range_end: cn(
                    "range-end relative rounded-r-(--cell-radius)! bg-muted",
                    classNames?.range_end,
                ),
                today: cn(
                    "*:after:pointer-events-none *:after:absolute *:after:start-1/2 *:after:bottom-1 *:after:z-10 *:after:size-[3px] *:after:-translate-x-1/2 *:after:rounded-full *:after:bg-primary *:after:transition-colors [&[data-disabled]>*]:after:bg-foreground/30 [&[data-selected]:not(.range-middle)>*]:after:bg-background",
                    classNames?.today,
                ),
                week_number: cn(
                    "size-9 p-0 text-xs font-medium text-muted-foreground/80",
                    classNames?.week_number,
                ),
                weekday: cn(
                    "w-9 p-0 text-xs font-semibold text-muted-foreground/80",
                    classNames?.weekday,
                ),
                ...classNames,
            }}
            components={{
                Root: CalendarRoot,
                DayButton: CalendarDayButton,
                Chevron: ({ className, orientation, ...props }) => {
                    if (orientation === "left") {
                        return (
                            <IconChevronLeft
                                stroke={2}
                                className={cn("size-4 fill-none!", className)}
                                {...props}
                            />
                        );
                    }

                    if (orientation === "right") {
                        return (
                            <IconChevronRight
                                stroke={2}
                                className={cn("size-4 fill-none!", className)}
                                {...props}
                            />
                        );
                    }

                    return (
                        <IconChevronDown
                            stroke={2}
                            className={cn("size-4 fill-none!", className)}
                            {...props}
                        />
                    );
                },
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
                "relative flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 border-0 leading-none font-normal normal-nums data-[range-end=true]:rounded-(--cell-radius) data-[range-end=true]:bg-primary data-[range-end=true]:text-primary-foreground data-[range-middle=true]:rounded-none data-[range-middle=true]:bg-muted data-[range-middle=true]:text-foreground data-[range-start=true]:rounded-(--cell-radius) data-[range-start=true]:bg-primary data-[range-start=true]:text-primary-foreground data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground [&>span]:text-xs [&>span]:opacity-70",
                className,
            )}
        />
    );
}
