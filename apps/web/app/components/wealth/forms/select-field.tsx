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
type Choice = { label: string; value: string; disabled?: boolean };
type SelectFieldProps = Omit<
    SelectRootProps<string>,
    "children" | "items" | "value" | "defaultValue" | "onValueChange"
> &
    SelectFieldHelp & {
        children?: ReactNode;
        items?: Choice[];
        className?: string;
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
        if (child.type === "option")
            return [
                {
                    label:
                        child.props.label ?? optionText(child.props.children),
                    value: String(
                        child.props.value ?? optionText(child.props.children),
                    ),
                    disabled: child.props.disabled,
                },
            ];
        return optionChoices(child.props.children);
    });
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
            value={value === undefined ? undefined : String(value ?? "")}
            onValueChange={(next) => onValueChange?.(next ?? "")}
            defaultValue={
                defaultValue === undefined || defaultValue === null
                    ? (choices.find((choice) => !choice.disabled)?.value ??
                      null)
                    : String(defaultValue)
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
    replacePlaceholderValue,
    onValueChange,
    containerClassName,
    className,
    ...props
}: Omit<SelectRootProps<string>, "items"> & {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    groupLabel?: string;
    replacePlaceholderValue?: string;
    items: Choice[];
    containerClassName?: string;
    className?: string;
}) {
    const id = useId();

    const valueChangeHandler: SelectRootProps<string>["onValueChange"] = (
        value,
        eventDetails,
    ) => {
        if (value === "" && replacePlaceholderValue !== undefined) {
            return onValueChange?.(replacePlaceholderValue, eventDetails);
        }
        return onValueChange?.(value, eventDetails);
    };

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

            <Select<string>
                items={items}
                onValueChange={valueChangeHandler}
                {...props}
            >
                <SelectTrigger
                    id={id}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                    className={cn(
                        "w-full min-w-0 font-semibold text-base data-placeholder:text-muted-foreground",
                        /** If the current value is "all", we will treat it as a placeholder */
                        // value === "all" && "data-placeholder:text-kumo-subtle",
                        className,
                    )}
                >
                    {icon && icon}
                    <SelectValue className="" />
                </SelectTrigger>

                <SelectContent position="popper">
                    {groupLabel ? (
                        <SelectGroup>
                            <SelectLabel>{groupLabel}</SelectLabel>

                            {items.map((item) => (
                                <SelectItem
                                    className="min-h-10 px-3 text-[15px]"
                                    key={`${id}-${item.value}`}
                                    disabled={item.disabled}
                                    value={item.value}
                                >
                                    {item.label}
                                </SelectItem>
                            ))}
                        </SelectGroup>
                    ) : (
                        items.map((item) => (
                            <SelectItem
                                className="min-h-10 px-3 text-[15px]"
                                key={`${id}-${item.value}`}
                                disabled={item.disabled}
                                value={item.value}
                            >
                                {item.label}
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
