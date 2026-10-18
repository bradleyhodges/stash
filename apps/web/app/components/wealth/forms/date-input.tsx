"use client";

import { useMaskito } from "@maskito/react";
import { Button } from "@repo/design-system/components/button";
import { Calendar } from "@repo/design-system/components/calendar";
import { Input } from "@repo/design-system/components/input";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { cn } from "@repo/design-system/lib/utils";
import { IconCalendar } from "@tabler/icons-react";
import {
    type ComponentProps,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";

const dateMask = {
    mask: [/\d/, /\d/, "/", /\d/, /\d/, "/", /\d/, /\d/, /\d/, /\d/],
};

/** Parse calendar dates without UTC conversions or rolling impossible dates forward. */
export function calendarDate(value: string): Date | undefined {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(year, month - 1, day, 12);
    if (
        year < 1000 ||
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    )
        return;
    return date;
}

function isoDate(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function dateFromDisplay(value: string): string {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) return "";
    const [day, month, year] = value.split("/");
    const iso = `${year}-${month}-${day}`;
    return calendarDate(iso) ? iso : "";
}

function displayDate(value: string): string {
    return calendarDate(value) ? value.split("-").reverse().join("/") : "";
}

function dateError(
    text: string,
    min: DateInputProps["min"],
    max: DateInputProps["max"],
): string {
    const iso = dateFromDisplay(text);
    if (text && !iso) return "Enter a valid date as DD/MM/YYYY.";
    if (iso && typeof min === "string" && iso < min)
        return `Choose ${displayDate(min)} or later.`;
    if (iso && typeof max === "string" && iso > max)
        return `Choose ${displayDate(max)} or earlier.`;
    return "";
}

type DateInputProps = Pick<
    ComponentProps<typeof Input>,
    | "id"
    | "name"
    | "value"
    | "defaultValue"
    | "required"
    | "disabled"
    | "readOnly"
    | "min"
    | "max"
    | "className"
    | "aria-describedby"
    | "aria-invalid"
> & {
    label: string;
    onValueChange?: (value: string) => void;
    onDraftChange?: (value: string) => void;
    inputRef?: (node: HTMLInputElement | null) => void;
    calendarProps?: ComponentProps<typeof Calendar>;
};

/** A typed date and shadcn calendar share one ISO form value; typing remains optional. */
export function DateInput({
    name,
    value,
    defaultValue,
    min,
    max,
    label,
    className,
    onValueChange,
    onDraftChange,
    inputRef,
    calendarProps,
    ...props
}: DateInputProps) {
    const initial = String(value ?? defaultValue ?? "");
    const [text, setText] = useState(() => displayDate(initial));
    const [open, setOpen] = useState(false);
    const [month, setMonth] = useState(
        () => calendarDate(initial) ?? new Date(),
    );
    const lastPublished = useRef(initial);
    const input = useRef<HTMLInputElement | null>(null);
    const maskRef = useMaskito({ options: dateMask });
    const ref = useCallback(
        (node: HTMLInputElement | null) => {
            input.current = node;
            maskRef(node);
            inputRef?.(node);
        },
        [maskRef, inputRef],
    );
    const iso = dateFromDisplay(text);
    const minimum = typeof min === "string" ? calendarDate(min) : undefined;
    const maximum = typeof max === "string" ? calendarDate(max) : undefined;

    useEffect(() => {
        if (value !== undefined && String(value) !== lastPublished.current) {
            lastPublished.current = String(value);
            setText(displayDate(String(value)));
            setMonth(calendarDate(String(value)) ?? new Date());
        }
    }, [value]);

    useEffect(() => {
        input.current?.setCustomValidity(dateError(text, min, max));
    }, [text, min, max]);

    function update(next: string) {
        setText(next);
        const nextIso = dateFromDisplay(next);
        input.current?.setCustomValidity(dateError(next, min, max));
        onDraftChange?.(next);
        // Do not publish an incomplete date to query filters or calculations.
        if (!next || nextIso) {
            lastPublished.current = nextIso;
            onValueChange?.(nextIso);
        }
        const selected = calendarDate(nextIso);
        if (selected) setMonth(selected);
    }

    return (
        <div className="relative min-w-0">
            <Input
                {...props}
                ref={ref}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="DD/MM/YYYY"
                className={cn("h-9 pe-10 normal-nums", className)}
                value={text}
                onInput={(event) => update(event.currentTarget.value)}
            />
            {name && (
                <input
                    type="hidden"
                    name={name}
                    value={iso}
                    disabled={props.disabled}
                />
            )}

            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger
                    render={
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="absolute inset-e-0 inset-y-0 h-9 w-11 rounded-s-none hover:bg-primary/10 hover:text-primary"
                            disabled={props.disabled || props.readOnly}
                            aria-label={`Choose ${label.toLowerCase()}`}
                        >
                            <IconCalendar className="size-4" />
                        </Button>
                    }
                />
                <PopoverContent align="end" className="w-auto p-0">
                    <Calendar
                        {...calendarProps}
                        mode="single"
                        selected={calendarDate(iso)}
                        month={month}
                        onMonthChange={setMonth}
                        weekStartsOn={1}
                        className="font-sans normal-nums [--cell-size:2.5rem]"
                        disabled={(date) =>
                            Boolean(
                                (minimum && isoDate(date) < isoDate(minimum)) ||
                                    (maximum &&
                                        isoDate(date) > isoDate(maximum)),
                            )
                        }
                        onSelect={(date) => {
                            update(date ? displayDate(isoDate(date)) : "");
                            setOpen(false);
                            input.current?.focus();
                        }}
                    />
                </PopoverContent>
            </Popover>
        </div>
    );
}
