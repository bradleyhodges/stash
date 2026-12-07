"use client";

import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@repo/design-system/components/command";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    type SelectRootProps,
    SelectTrigger,
    SelectValue,
} from "@repo/design-system/components/select";
import { cn } from "@repo/design-system/lib/utils";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import type { JSX } from "react";
import {
    Children,
    cloneElement,
    isValidElement,
    type ReactElement,
    type ReactNode,
    useId,
    useRef,
    useState,
} from "react";
import { FieldLayout } from "./field-layout";
import {
    FieldError,
    useFieldBinding,
    useFieldErrorReporter,
} from "./form-state";

/** Select a timezone and include it in native form submissions. */
export const TimezoneSelectField = ({
    defaultValue,
    value,
    onValueChange,
    containerClassName,
    showLabel = true,
    label,
    hint,
    help,
    orientation = "vertical",
    hintClassName,
    className,
    triggerContainerClassName,
    suppressErrorMessage = false,
    onFieldError,
    onFieldErrorCleared,
    ...props
}: Omit<
    SelectFieldProps,
    "value" | "defaultValue" | "items" | "renderItem" | "children"
> & {
    defaultValue?: string | null;
    value?: string | null;
}): JSX.Element => {
    const id = useId();
    const timezoneFormatters = useRef<Map<string, Intl.DateTimeFormat> | null>(
        null,
    );
    const [formattedTimezones, setFormattedTimezones] = useState<
        TimezoneChoice[] | null
    >(null);
    const open = formattedTimezones !== null;
    const [localValue, setLocalValue] = useState<string | null>(null);
    const selectedValue =
        value === undefined ? (localValue ?? defaultValue) : value;
    const binding = useFieldBinding({
        name: props.name,
        label,
        value: selectedValue,
        required: props.required,
        disabled: props.disabled,
    });
    useFieldErrorReporter(binding.error, onFieldError, onFieldErrorCleared);

    /** Allocate formatters on first use and take a fresh offset snapshot on each opening. */
    const changeOpen = (nextOpen: boolean): void => {
        if (!nextOpen) {
            setFormattedTimezones(null);
            return;
        }

        timezoneFormatters.current ??= new Map();
        setFormattedTimezones(timezoneChoices(timezoneFormatters.current));
    };

    return (
        <FieldLayout
            id={id}
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            orientation={orientation}
            containerClassName={containerClassName}
            hintClassName={hintClassName}
        >
            {props.name && (
                <input
                    type="hidden"
                    name={props.name}
                    value={selectedValue ?? ""}
                    disabled={props.disabled}
                />
            )}

            <Popover onOpenChange={changeOpen} open={open}>
                <div
                    data-slot="input-container"
                    className={cn(
                        "group relative m-0 flex h-9 w-full flex-col items-start justify-start",
                        triggerContainerClassName,
                    )}
                >
                    <PopoverTrigger
                        id={id}
                        ref={binding.ref}
                        aria-invalid={binding.error ? true : undefined}
                        aria-describedby={controlDescription(
                            id,
                            hint,
                            binding.error,
                        )}
                        disabled={props.disabled}
                        aria-expanded={open}
                        className={cn(
                            "peer group/select-trigger relative z-20 flex h-9 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-gray-300/80 bg-field-solid px-3.5 py-0 text-base font-medium whitespace-nowrap text-black shadow-xs transition-[border-color,box-shadow,background-color] duration-200 outline-none placeholder:text-sm focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&>svg:last-child]:hidden",
                            className,
                        )}
                        role="combobox"
                        type="button"
                        tabIndex={0}
                        aria-haspopup="listbox"
                        data-slot="select-trigger"
                        data-size="default"
                    >
                        <span
                            className={cn(
                                "truncate",
                                !selectedValue && "text-muted-foreground",
                            )}
                        >
                            {selectedValue
                                ? selectedValue.replace(/_/g, " ")
                                : "Select timezone"}
                        </span>

                        <span aria-hidden="true">
                            <IconChevronDown className="size-4 shrink-0 opacity-50 transition-transform duration-200 group-aria-expanded/select-trigger:rotate-180 motion-reduce:transition-none" />
                        </span>
                    </PopoverTrigger>

                    <div
                        aria-hidden="true"
                        data-slot="input-border"
                        className="pointer-events-none absolute -inset-px z-10 rounded-[15px] bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] select-none peer-aria-invalid:opacity-100"
                    />
                </div>

                <PopoverContent
                    align="start"
                    side="bottom"
                    className="w-full min-w-(--anchor-width) border-input p-0!"
                    naked
                    id={`${id}-options`}
                >
                    <Command
                        filter={(value, search) => {
                            const normalizedValue = value.toLowerCase();
                            const normalizedSearch = search
                                .toLowerCase()
                                .replace(/\s+/g, "");

                            return normalizedValue.includes(normalizedSearch)
                                ? 1
                                : 0;
                        }}
                        className="p-0!"
                    >
                        <div className="border-b border-input p-1">
                            <CommandInput placeholder="Search timezone..." />
                        </div>

                        <CommandList className="p-1">
                            <CommandEmpty>No timezone found.</CommandEmpty>

                            <CommandGroup>
                                {formattedTimezones?.map(
                                    ({ value: itemValue, label, offset }) => (
                                        <CommandItem
                                            key={itemValue}
                                            onSelect={(currentValue) => {
                                                const newValue =
                                                    currentValue ===
                                                    selectedValue
                                                        ? ""
                                                        : currentValue;
                                                onValueChange?.(newValue);
                                                setLocalValue(newValue);
                                                binding.change(newValue);
                                                changeOpen(false);
                                            }}
                                            value={itemValue}
                                            className="relative flex min-h-6 w-full cursor-pointer items-center gap-2 rounded-sm px-3 py-1.5 text-base font-medium outline-hidden transition-colors select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2"
                                        >
                                            <div className="flex w-full flex-1 shrink-0 items-center justify-between gap-2 whitespace-nowrap">
                                                <span className="flex flex-row items-center gap-3">
                                                    <span className="text-sm leading-none text-muted-foreground">
                                                        {offset}
                                                    </span>

                                                    <span>{label}</span>
                                                </span>

                                                {selectedValue ===
                                                    itemValue && (
                                                    <IconCheck
                                                        aria-hidden="true"
                                                        className="size-4 shrink-0 grow-0 self-end text-primary"
                                                        size={16}
                                                    />
                                                )}
                                            </div>
                                        </CommandItem>
                                    ),
                                )}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>

            {!suppressErrorMessage && (
                <FieldError id={`${id}-error`} message={binding.error} />
            )}
        </FieldLayout>
    );
};

interface SelectFieldHelp {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    orientation?: "vertical" | "horizontal";
    hintClassName?: string;
}
interface Choice {
    label: string;
    value: string | null;
    disabled?: boolean;
    icon?: ReactNode;
    content?: ReactNode;
}
type SelectFieldProps = Omit<
    SelectRootProps<string | null>,
    "children" | "items" | "value" | "defaultValue" | "onValueChange"
> &
    SelectFieldHelp & {
        children?: ReactNode;
        items?: Choice[];
        className?: string;
        containerClassName?: string;
        triggerContainerClassName?: string;
        renderItem?: (item: Choice) => ReactNode;
        value?: string | number | null;
        defaultValue?: string | number | null;
        onValueChange?: (value: string) => void;
        rejectClassNames?: boolean;
        onFieldError?: (error: string) => void;
        onFieldErrorCleared?: () => void;
        suppressErrorMessage?: boolean;
        advanced?: boolean;
    };
interface OptionProps {
    children?: ReactNode;
    value?: string | number;
    disabled?: boolean;
    label?: string;
}

const optionText = (children: ReactNode): string => {
    return Children.toArray(children)
        .map((child) =>
            isValidElement<OptionProps>(child)
                ? optionText(child.props.children)
                : String(child),
        )
        .join("")
        .replace(/\s+/g, " ")
        .trim();
};

const optionContent = (children: ReactNode) => {
    const nodes = Children.toArray(children).filter(
        (child) => typeof child !== "string" || child.trim() !== "",
    );

    return nodes.some((node) => isValidElement(node)) ? nodes : null;
};

/**
 * Converts a declarative option to the choice shape used by the select, with a null value
 * for an empty option.
 *
 * @param child - The option element to read.
 *
 * @returns Its normalized label, value and optional rendered content.
 */
const choiceFromOption = (child: ReactElement<OptionProps>): Choice => {
    const text = optionText(child.props.children);
    const value = child.props.value ?? text;

    return {
        label: child.props.label ?? text,
        value: value === "" ? null : String(value),
        disabled: child.props.disabled,
        content: optionContent(child.props.children) ?? undefined,
    };
};

/**
 * Uses a supplied renderer first, then falls back to the choice's content, icon or text.
 *
 * @param item - The selected choice.
 * @param renderItem - An optional custom renderer.
 *
 * @returns The formatted option content.
 */
const choiceNode = (
    item: Choice,
    renderItem?: (item: Choice) => ReactNode,
): ReactNode => {
    if (renderItem) return renderItem(item);
    if (item.content)
        return (
            <span className="flex min-w-0 items-center gap-2">
                {item.content}
            </span>
        );
    if (item.icon)
        return (
            <span className="flex min-w-0 items-center gap-2">
                {item.icon}

                <span>{item.label}</span>
            </span>
        );

    return item.label;
};

const renderChoice = (
    item: Choice,
    renderItem: ((item: Choice) => ReactNode) | undefined,
    key?: string,
) => (
    <SelectItem
        key={key}
        className="min-h-6 cursor-pointer px-3 py-1.5 text-base font-medium"
        disabled={item.disabled}
        label={item.label}
        value={item.value}
    >
        {choiceNode(item, renderItem)}
    </SelectItem>
);

/**
 * Supplies a selected-value renderer only when a choice needs custom presentation.
 *
 * @param items - The available choices.
 * @param renderItem - An optional custom renderer.
 *
 * @returns A renderer that resolves the selected choice, if needed.
 */
const renderSelectedChoice = (
    items: Choice[],
    renderItem?: (item: Choice) => ReactNode,
): ((value: string | null) => ReactNode) | undefined => {
    if (!renderItem && !items.some((item) => item.content ?? item.icon))
        return undefined;

    return (value: string | null) => {
        const item = items.find((choice) => choice.value === value);

        return item ? choiceNode(item, renderItem) : null;
    };
};

const SelectMenu = ({
    items,
    groupLabel,
    renderItem,
}: {
    items: Choice[];
    groupLabel?: string;
    renderItem?: (item: Choice) => ReactNode;
}) => {
    const options = items.map((item) =>
        renderChoice(item, renderItem, String(item.value)),
    );

    return groupLabel ? (
        <SelectGroup>
            <SelectLabel>{groupLabel}</SelectLabel>

            {options}
        </SelectGroup>
    ) : (
        options
    );
};

/** Options feed the shared Select. Groups, separators, and other children stay in the menu. */
const readSelectChildren = (
    children: ReactNode,
    renderItem?: (item: Choice) => ReactNode,
) => {
    const items: Choice[] = [];

    return { items, menu: mapSelectChildren(children, items, renderItem) };
};

const mapSelectChildren = (
    children: ReactNode,
    items: Choice[],
    renderItem?: (item: Choice) => ReactNode,
): ReactNode => {
    return Children.map(children, (child) => {
        if (!isValidElement<OptionProps>(child)) return child;
        if (child.type === "option") {
            const choice = choiceFromOption(child);
            items.push(choice);

            return renderChoice(choice, renderItem);
        }
        if (child.props.children == null) return child;
        const count = items.length;
        const mapped = mapSelectChildren(
            child.props.children,
            items,
            renderItem,
        );
        if (items.length === count) return child;

        return cloneElement(child, undefined, mapped);
    });
};

const selectValue = (value: string | number | null) =>
    value === null || value === "" ? null : String(value);

interface TimezoneChoice {
    value: string;
    label: string;
    offset: string;
    numericOffset: number;
}

/** Retain one offset formatter for each supported zone requested by this picker. */
const offsetFormatter = (
    formatters: Map<string, Intl.DateTimeFormat>,
    timeZone: string,
): Intl.DateTimeFormat => {
    const cached = formatters.get(timeZone);
    if (cached) return cached;

    const formatter = new Intl.DateTimeFormat("en", {
        timeZone,
        timeZoneName: "shortOffset",
    });
    formatters.set(timeZone, formatter);
    return formatter;
};

/** Recalculate and order the offsets for one instant, including fractional hours and summer time. */
const timezoneChoices = (
    formatters: Map<string, Intl.DateTimeFormat>,
): TimezoneChoice[] => {
    const now = new Date();

    return ["UTC", ...Intl.supportedValuesOf("timeZone")]
        .map((timezone) => {
            const offset =
                offsetFormatter(formatters, timezone)
                    .formatToParts(now)
                    .find((part) => part.type === "timeZoneName")?.value ??
                "GMT";
            const [hours, minutes = 0] = offset.slice(3).split(":").map(Number);

            return {
                label: timezone.replace(/_/g, " "),
                numericOffset:
                    hours * 60 +
                    (offset.startsWith("GMT-") ? -minutes : minutes),
                offset: offset === "GMT" ? "GMT+0" : offset,
                value: timezone,
            };
        })
        .sort((a, b) => a.numericOffset - b.numericOffset);
};

export const SelectField = ({
    children,
    items,
    defaultValue,
    value,
    onValueChange,
    containerClassName,
    renderItem,
    advanced = false,
    ...props
}: SelectFieldProps): JSX.Element => {
    const parsed =
        items === undefined && children != null
            ? readSelectChildren(children, renderItem)
            : null;
    const choices = items ?? parsed?.items ?? [];

    return (
        <ListSelectField
            {...props}
            items={choices}
            renderItem={renderItem}
            menu={parsed?.menu}
            value={value === undefined ? undefined : selectValue(value)}
            onValueChange={(next) => onValueChange?.(next ?? "")}
            defaultValue={
                defaultValue === undefined
                    ? (choices.find((choice) => !choice.disabled)?.value ??
                      null)
                    : selectValue(defaultValue)
            }
            containerClassName={containerClassName}
            advanced={advanced}
        />
    );
};

const controlDescription = (id: string, hint?: string, error?: string) => {
    return (
        [hint && `${id}-hint`, error && `${id}-error`]
            .filter(Boolean)
            .join(" ") || undefined
    );
};

/**
 * Registers a controlled or local list selection with the shared form and exposes its
 * validation errors.
 *
 * @param props - The available options, selection and field presentation.
 */
export const ListSelectField = ({
    label,
    hint,
    help,
    showLabel = true,
    orientation = "vertical",
    hintClassName,
    items,
    icon,
    groupLabel,
    containerClassName,
    className,
    triggerContainerClassName,
    renderItem,
    menu,
    onValueChange,
    rejectClassNames = false,
    suppressErrorMessage = false,
    onFieldError,
    onFieldErrorCleared,
    advanced = false,
    ...props
}: Omit<SelectRootProps<string | null>, "items"> & {
    label: string;
    hint?: string;
    help?: string | ReactNode;
    showLabel?: boolean;
    orientation?: "vertical" | "horizontal";
    hintClassName?: string;
    icon?: ReactNode;
    groupLabel?: string;
    items: Choice[];
    containerClassName?: string;
    className?: string;
    triggerContainerClassName?: string;
    renderItem?: (item: Choice) => ReactNode;
    menu?: ReactNode;
    rejectClassNames?: boolean;
    suppressErrorMessage?: boolean;
    onFieldError?: (error: string) => void;
    onFieldErrorCleared?: () => void;
    advanced?: boolean;
}): JSX.Element => {
    const id = useId();
    const [localValue, setLocalValue] = useState(props.defaultValue ?? null);
    const value = props.value === undefined ? localValue : props.value;
    const binding = useFieldBinding({
        name: props.name,
        label,
        value,
        required: props.required,
        disabled: props.disabled,
    });
    useFieldErrorReporter(binding.error, onFieldError, onFieldErrorCleared);

    return (
        <FieldLayout
            id={id}
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            orientation={orientation}
            containerClassName={containerClassName}
            hintClassName={cn(
                orientation === "vertical" && "mt-1 text-xs",
                hintClassName,
            )}
            advanced={advanced}
        >
            <Select<string | null>
                items={items}
                {...props}
                value={value}
                onValueChange={(value, details) => {
                    if (
                        value === null &&
                        !items.some((item) => item.value === null)
                    ) {
                        details.cancel();

                        return;
                    }
                    onValueChange?.(value, details);
                    setLocalValue(value);
                    binding.change(value ?? "");
                }}
            >
                <SelectTrigger
                    id={id}
                    ref={binding.ref}
                    aria-invalid={binding.error ? true : undefined}
                    aria-describedby={controlDescription(
                        id,
                        hint,
                        binding.error,
                    )}
                    className={cn(
                        !rejectClassNames &&
                            "w-full min-w-0 bg-white text-base font-medium data-placeholder:text-muted-foreground",
                        className,
                    )}
                    containerClassName={triggerContainerClassName}
                >
                    {icon && icon}

                    <SelectValue>
                        {renderSelectedChoice(items, renderItem)}
                    </SelectValue>
                </SelectTrigger>

                <SelectContent position="popper" className="min-w-fit p-1">
                    {menu ?? (
                        <SelectMenu
                            items={items}
                            groupLabel={groupLabel}
                            renderItem={renderItem}
                        />
                    )}
                </SelectContent>
            </Select>

            {!suppressErrorMessage && (
                <FieldError id={`${id}-error`} message={binding.error} />
            )}
        </FieldLayout>
    );
};
