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
import {
    Children,
    cloneElement,
    isValidElement,
    type ReactElement,
    type ReactNode,
    useId,
} from "react";
import { InfoPopover } from "../shared/info-popover";

type SelectFieldHelp = {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
};
type Choice = {
    label: string;
    value: string | null;
    disabled?: boolean;
    icon?: ReactNode;
    content?: ReactNode;
};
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

type OptionProps = {
    children?: ReactNode;
    value?: string | number;
    disabled?: boolean;
    label?: string;
};

function optionText(children: ReactNode): string {
    return Children.toArray(children)
        .map((child) =>
            isValidElement<OptionProps>(child)
                ? optionText(child.props.children)
                : String(child),
        )
        .join("")
        .replace(/\s+/g, " ")
        .trim();
}

function optionContent(children: ReactNode) {
    const nodes = Children.toArray(children).filter(
        (child) => typeof child !== "string" || child.trim() !== "",
    );
    return nodes.some((node) => isValidElement(node)) ? nodes : null;
}

function choiceFromOption(child: ReactElement<OptionProps>): Choice {
    const text = optionText(child.props.children);
    const value = child.props.value ?? text;
    return {
        label: child.props.label ?? text,
        value: value === "" ? null : String(value),
        disabled: child.props.disabled,
        content: optionContent(child.props.children) ?? undefined,
    };
}

function choiceNode(item: Choice, renderItem?: (item: Choice) => ReactNode) {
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
}

function renderChoice(
    item: Choice,
    renderItem: ((item: Choice) => ReactNode) | undefined,
    key?: string,
) {
    return (
        <SelectItem
            key={key}
            className="min-h-6 cursor-pointer px-3 py-1.5 font-medium text-base"
            disabled={item.disabled}
            label={item.label}
            value={item.value}
        >
            {choiceNode(item, renderItem)}
        </SelectItem>
    );
}

/** Options feed the shared Select. Groups, separators, and other children stay in the menu. */
function readSelectChildren(
    children: ReactNode,
    renderItem?: (item: Choice) => ReactNode,
) {
    const items: Choice[] = [];
    return { items, menu: mapSelectChildren(children, items, renderItem) };
}

function mapSelectChildren(
    children: ReactNode,
    items: Choice[],
    renderItem?: (item: Choice) => ReactNode,
): ReactNode {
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
    containerClassName,
    renderItem,
    ...props
}: SelectFieldProps) {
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
    menu,
    onValueChange,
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
    menu?: ReactNode;
}) {
    const id = useId();

    return (
        <div
            className={cn(
                "relative",
                showLabel && "space-y-1",
                containerClassName,
            )}
        >
            <div
                className={cn(
                    "flex items-center gap-1",
                    showLabel ? "min-h-5" : "h-0!",
                )}
            >
                <label
                    htmlFor={id}
                    className={cn(
                        "font-semibold text-[#32373d] text-sm",
                        !showLabel && "sr-only",
                    )}
                >
                    {label}
                </label>

                {showLabel && help && (
                    <InfoPopover title={label}>{help}</InfoPopover>
                )}
            </div>

            <Select<string | null>
                items={items}
                {...props}
                onValueChange={(value, details) => {
                    if (
                        value === null &&
                        !items.some((item) => item.value === null)
                    ) {
                        details.cancel();
                        return;
                    }
                    onValueChange?.(value, details);
                }}
            >
                <SelectTrigger
                    id={id}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                    className={cn(
                        "w-full min-w-0 bg-white font-medium text-base data-placeholder:text-muted-foreground",
                        className,
                    )}
                >
                    {icon && icon}
                    <SelectValue>
                        {renderItem ||
                        items.some((item) => item.content ?? item.icon)
                            ? (value: string | null) => {
                                  const item = items.find(
                                      (item) => item.value === value,
                                  );
                                  return item
                                      ? choiceNode(item, renderItem)
                                      : null;
                              }
                            : undefined}
                    </SelectValue>
                </SelectTrigger>

                <SelectContent position="popper" className="min-w-fit p-1">
                    {menu ??
                        (groupLabel ? (
                            <SelectGroup>
                                <SelectLabel>{groupLabel}</SelectLabel>
                                {items.map((item) =>
                                    renderChoice(
                                        item,
                                        renderItem,
                                        `${id}-${String(item.value)}`,
                                    ),
                                )}
                            </SelectGroup>
                        ) : (
                            items.map((item) =>
                                renderChoice(
                                    item,
                                    renderItem,
                                    `${id}-${String(item.value)}`,
                                ),
                            )
                        ))}
                </SelectContent>
            </Select>

            {hint && (
                <p id={`${id}-hint`} className="mt-1 text-kumo-subtle text-xs">
                    {hint}
                </p>
            )}
        </div>
    );
}
