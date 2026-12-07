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
    type ReactElement,
    useCallback,
    useEffect,
    useRef,
    useState,
} from "react";
import {
    calendarDate,
    dateFromDisplay,
    displayDate,
    isoDate,
} from "./date-values";

const DATE_MASK = {
    mask: [/\d/, /\d/, "/", /\d/, /\d/, "/", /\d/, /\d/, /\d/, /\d/],
};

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

/**
 * Keeps an editable date and calendar in sync with a single ISO form value.
 *
 * @param props - Input constraints, calendar options and change handlers.
 *
 * @returns A typed date field with an optional calendar picker.
 */
export const DateInput = ({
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
}: DateInputProps): ReactElement => {
    const initial = String(value ?? defaultValue ?? "");
    const [text, setText] = useState(() => displayDate(initial));
    const [open, setOpen] = useState(false);
    const [month, setMonth] = useState(
        () => calendarDate(initial) ?? new Date(),
    );
    const lastPublished = useRef(initial);
    const input = useRef<HTMLInputElement | null>(null);
    const maskRef = useMaskito({ options: DATE_MASK });

    // Keep masking, validation and any parent field binding on the visible input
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

    // Reset both views when the parent supplies a different controlled date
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

    /** Publishes valid dates and clears while retaining incomplete text in the visible field. */
    const update = (next: string): void => {
        setText(next);
        const nextIso = dateFromDisplay(next);
        input.current?.setCustomValidity(dateError(next, min, max));
        onDraftChange?.(next);

        // Publish only complete dates or an explicit clear to filters and calculations
        if (!next || nextIso) {
            lastPublished.current = nextIso;
            onValueChange?.(nextIso);
        }
        const selected = calendarDate(nextIso);
        if (selected) setMonth(selected);
    };

    return (
        <div className="relative min-w-0">
            <Input
                {...props}
                ref={ref}
                type="text"
                inputMode="numeric"
                placeholder="DD/MM/YYYY"
                className={cn("keeper-ignore h-9 pe-10 normal-nums", className)}
                value={text}
                onInput={(event) => update(event.currentTarget.value)}
                data-1p-ignore
                data-bwignore="true"
                autoComplete="off"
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
                            size="base"
                            shape="square"
                            className="inset-e-0 absolute inset-y-0 h-9 w-11 rounded-s-none hover:bg-primary/10 hover:text-primary"
                            disabled={props.disabled || props.readOnly}
                            aria-label={`Choose ${label.toLowerCase()}`}
                        >
                            <IconCalendar
                                className="size-4"
                                aria-hidden="true"
                            />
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
};

/** Returns the first validity error for a draft date and its ISO bounds. */
const dateError = (
    text: string,
    min: DateInputProps["min"],
    max: DateInputProps["max"],
): string => {
    const iso = dateFromDisplay(text);
    if (text && !iso) return "Enter a valid date as DD/MM/YYYY.";
    if (iso && typeof min === "string" && iso < min)
        return `Choose ${displayDate(min)} or later.`;
    if (iso && typeof max === "string" && iso > max)
        return `Choose ${displayDate(max)} or earlier.`;

    return "";
};
