"use client";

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
import { Children, isValidElement, type ReactNode, useId } from "react";
import { InfoPopover } from "../shared/info-popover";

type SelectFieldHelp = {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
};
type Choice = { label: string; value: string | null; disabled?: boolean };
type SelectFieldProps = Omit<
    SelectRootProps<string | null>,
    "children" | "items" | "value" | "defaultValue" | "onValueChange"
> &
    SelectFieldHelp & {
        children?: ReactNode;
        items?: Choice[];
        className?: string;
        containerClassName?: string;
        renderItem?: (item: Choice) => ReactNode;
        value?: string | number | null;
        defaultValue?: string | number | null;
        onValueChange?: (value: string) => void;
    };

function optionText(children: ReactNode): string {
    return Children.toArray(children)
        .map((child) =>
            isValidElement<{ children?: ReactNode }>(child)
                ? optionText(child.props.children)
                : String(child),
        )
        .join("");
}

/** Option declarations are data only; every visible control uses the shared Select. */
function optionChoices(children: ReactNode): Choice[] {
    return Children.toArray(children).flatMap((child) => {
        if (
            !isValidElement<{
                children?: ReactNode;
                value?: string | number;
                disabled?: boolean;
                label?: string;
            }>(child)
        )
            return [];
        if (child.type === "option") {
            const value = child.props.value ?? optionText(child.props.children);
            return [
                {
                    label:
                        child.props.label ?? optionText(child.props.children),
                    value: value === "" ? null : String(value),
                    disabled: child.props.disabled,
                },
            ];
        }
        return optionChoices(child.props.children);
    });
}

function selectValue(value: string | number | null) {
    return value === null || value === "" ? null : String(value);
}

export function SelectField({
    children,
    items,
    defaultValue,
    value,
    onValueChange,
    ...props
}: SelectFieldProps) {
    const choices = items ?? optionChoices(children);
    return (
        <ListSelectField
            {...props}
            items={choices}
            value={value === undefined ? undefined : selectValue(value)}
            onValueChange={(next) => onValueChange?.(next ?? "")}
            defaultValue={
                defaultValue === undefined
                    ? (choices.find((choice) => !choice.disabled)?.value ??
                      null)
                    : selectValue(defaultValue)
            }
        />
    );
}

export function ListSelectField({
    label,
    hint,
    help,
    showLabel = true,
    items,
    icon,
    groupLabel,
    containerClassName,
    className,
    renderItem,
    ...props
}: Omit<SelectRootProps<string | null>, "items"> & {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    groupLabel?: string;
    items: Choice[];
    containerClassName?: string;
    className?: string;
    renderItem?: (item: Choice) => ReactNode;
}) {
    const id = useId();

    return (
        <div
            className={cn(
                "relative",
                showLabel && "space-y-1.5",
                containerClassName,
            )}
        >
            <div
                className={cn(
                    "flex items-center gap-1",
                    showLabel ? "min-h-7" : "h-0!",
                )}
            >
                <label
                    htmlFor={id}
                    className={cn(
                        "font-medium text-sm",
                        !showLabel && "sr-only",
                    )}
                >
                    {label}
                </label>

                {showLabel && help && (
                    <InfoPopover title={label}>{help}</InfoPopover>
                )}
            </div>

            <Select<string | null> items={items} {...props}>
                <SelectTrigger
                    id={id}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                    className={cn(
                        "w-full min-w-0 font-semibold text-base data-placeholder:text-muted-foreground",
                        className,
                    )}
                >
                    {icon && icon}
                    <SelectValue>
                        {renderItem
                            ? (value: string | null) => {
                                  const item = items.find(
                                      (item) => item.value === value,
                                  );
                                  return item ? renderItem(item) : null;
                              }
                            : undefined}
                    </SelectValue>
                </SelectTrigger>

                <SelectContent position="popper" className="min-w-fit p-1">
                    {groupLabel ? (
                        <SelectGroup>
                            <SelectLabel>{groupLabel}</SelectLabel>

                            {items.map((item) => (
                                <SelectItem
                                    className="min-h-6 cursor-pointer px-3 py-1.5 font-medium text-base"
                                    key={`${id}-${String(item.value)}`}
                                    disabled={item.disabled}
                                    label={item.label}
                                    value={item.value}
                                >
                                    {renderItem ? renderItem(item) : item.label}
                                </SelectItem>
                            ))}
                        </SelectGroup>
                    ) : (
                        items.map((item) => (
                            <SelectItem
                                className="min-h-6 cursor-pointer px-3 py-1.5 font-medium text-base"
                                key={`${id}-${String(item.value)}`}
                                disabled={item.disabled}
                                label={item.label}
                                value={item.value}
                            >
                                {renderItem ? renderItem(item) : item.label}
                            </SelectItem>
                        ))
                    )}
                </SelectContent>
            </Select>

            {hint && (
                <p
                    id={`${id}-hint`}
                    className="text-kumo-subtle text-sm leading-5"
                >
                    {hint}
                </p>
            )}
        </div>
    );
}
