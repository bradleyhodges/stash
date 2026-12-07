"use client";

import { Button } from "@repo/design-system/components/button";
import { Calendar } from "@repo/design-system/components/calendar";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import {
    ToggleGroup,
    ToggleGroupItem,
} from "@repo/design-system/components/toggle-group";
import { IconCalendar } from "@tabler/icons-react";
import type { JSX } from "react";
import * as React from "react";
import type { DateRange } from "react-day-picker";
import { formatCustomRange } from "@/lib/dateFormat";

export type TimeRangePeriod =
    | "day"
    | "week"
    | "month"
    | "year"
    | "all"
    | "custom";

export interface TimeRangeValue {
    period: TimeRangePeriod;
    startDate?: Date;
    endDate?: Date;
}

interface TimeRangePickerProps {
    value: TimeRangeValue;
    onChange: (value: TimeRangeValue) => void;
    className?: string;
}

const PRESETS = [
    { value: "week", label: "7d" },
    { value: "month", label: "30d" },
    { value: "year", label: "1y" },
    { value: "all", label: "All" },
] as const;

/** Select a preset or edit a custom range using the calendar date at opening time. */
export const TimeRangePicker = ({
    value,
    onChange,
    className,
}: TimeRangePickerProps): JSX.Element => {
    const [openedAt, setOpenedAt] = React.useState<Date | null>(null);
    const customLabel =
        value.period === "custom" && value.startDate && value.endDate
            ? formatCustomRange(value.startDate, value.endDate)
            : "Custom";

    return (
        <ToggleGroup
            variant="outline"
            value={[value.period]}
            onValueChange={(next) => {
                const preset = PRESETS.find((item) => item.value === next[0]);
                if (preset)
                    onChange({
                        period: preset.value,
                        startDate: undefined,
                        endDate: undefined,
                    });
            }}
            className={className}
        >
            {PRESETS.map((preset) => (
                <ToggleGroupItem key={preset.value} value={preset.value}>
                    {preset.label}
                </ToggleGroupItem>
            ))}

            <Popover
                open={openedAt !== null}
                onOpenChange={(open) => setOpenedAt(open ? new Date() : null)}
            >
                <PopoverTrigger render={<ToggleGroupItem value="custom" />}>
                    <IconCalendar aria-hidden="true" />

                    {customLabel}
                </PopoverTrigger>

                <PopoverContent className="z-1100 w-auto p-0" align="end">
                    {openedAt && (
                        <CustomRangeEditor
                            key={`${value.startDate?.getTime()}:${value.endDate?.getTime()}`}
                            value={value}
                            today={openedAt}
                            onApply={onChange}
                            onClose={() => setOpenedAt(null)}
                        />
                    )}
                </PopoverContent>
            </Popover>
        </ToggleGroup>
    );
};

/** Keep edits local until Apply and discard them when the popover closes. */
const CustomRangeEditor = ({
    value,
    today,
    onApply,
    onClose,
}: {
    value: TimeRangeValue;
    today: Date;
    onApply: (value: TimeRangeValue) => void;
    onClose: () => void;
}) => {
    const [range, setRange] = React.useState<DateRange | undefined>(() =>
        value.startDate || value.endDate
            ? { from: value.startDate, to: value.endDate }
            : undefined,
    );

    return (
        <div className="p-3">
            <Calendar
                mode="range"
                defaultMonth={range?.from}
                selected={range}
                onSelect={setRange}
                numberOfMonths={2}
                disabled={{ after: today }}
            />

            <div className="mt-3 flex items-center justify-end gap-2 border-t pt-3">
                <Button variant="outline" size="sm" onClick={onClose}>
                    Cancel
                </Button>

                <Button
                    size="sm"
                    disabled={!range?.from || !range.to}
                    onClick={() => {
                        if (!range?.from || !range.to) return;
                        onApply({
                            period: "custom",
                            startDate: range.from,
                            endDate: range.to,
                        });
                        onClose();
                    }}
                >
                    Apply
                </Button>
            </div>
        </div>
    );
};
