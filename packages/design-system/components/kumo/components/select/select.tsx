import { Select as SelectBase } from "@base-ui/react/select";
import { CaretUpDownIcon, CheckIcon } from "@phosphor-icons/react";
import type { ReactNode, Ref } from "react";
import { useId, useState } from "react";
import { cn } from "../../utils/cn";
import {
    type PortalContainer,
    usePortalContainer,
} from "../../utils/portal-provider";
import { Field, type FieldErrorMatch } from "../field/field";
import type { KumoInputSize } from "../input/input";
import { Label } from "../label/label";
import { SkeletonLine } from "../loader/skeleton-line";
import type {
    KumoSelectSize,
    KumoSelectVariantsProps,
} from "./select.variants";
import {
    KUMO_SELECT_DEFAULT_VARIANTS,
    selectVariants,
} from "./select.variants";

const triggerIconStyles: Record<
    KumoInputSize,
    { iconSize: number; className: string }
> = {
    xs: { iconSize: 12, className: "text-kumo-subtle" },
    sm: { iconSize: 14, className: "text-kumo-subtle" },
    base: { iconSize: 16, className: "text-kumo-subtle" },
    lg: { iconSize: 18, className: "text-kumo-subtle" },
};

/**
 * Shape for items that carry extra metadata (disabled state, tooltip).
 * Plain `ReactNode` values are still supported for backward compatibility.
 */
export interface SelectItemDescriptor {
    /** Display label for the option. */
    label: ReactNode;
    /** When `true`, the option cannot be selected. */
    disabled?: boolean;
}

/** Value type accepted by the `items` object-map prop. */
export type SelectItemValue = ReactNode | SelectItemDescriptor;

function isItemDescriptor(
    value: SelectItemValue,
): value is SelectItemDescriptor {
    if (value === null || value === undefined) return false;
    if (typeof value !== "object" || Array.isArray(value)) return false;
    // React elements have $$typeof — exclude them
    if ("$$typeof" in (value as object)) return false;
    // Promises are not descriptors
    if (value instanceof Promise) return false;
    // Must have a defined label (not just the key existing)
    const candidate = value as unknown as Record<string, unknown>;
    return "label" in candidate && candidate.label !== undefined;
}

/**
 * Normalizes items to array format for Base UI.
 * Object maps are converted to array format so Base UI can properly
 * handle value matching and placeholder display.
 */
function normalizeItems<T>(
    items:
        | Record<string, SelectItemValue>
        | ReadonlyArray<{ label: ReactNode; value: T }>,
): ReadonlyArray<{ label: ReactNode; value: T }> {
    if (Array.isArray(items)) {
        return items;
    }
    // Convert object map to array format
    return Object.entries(items).map(([key, entry]) => ({
        value: key as T,
        label: isItemDescriptor(entry) ? entry.label : entry,
    }));
}

/**
 * Auto-generates Select.Option elements from items prop.
 * Only used when children are not explicitly provided.
 * Filters out null values (typically used for placeholders).
 */
function renderOptionsFromItems<T>(
    items:
        | Record<string, SelectItemValue>
        | ReadonlyArray<{ label: ReactNode; value: T }>,
    getKey: (value: unknown) => string,
): ReactNode {
    const normalizedItems = normalizeItems(items);

    // Build a lookup for disabled metadata from object-map items.
    // Object-map keys are always strings (Record<string, ...>), so the lookup
    // uses string keys. The array form ({ label, value }[]) does not support
    // descriptors — consumers should use the children API for that case.
    const disabledLookup = new Map<string, { disabled?: boolean }>();
    if (!Array.isArray(items)) {
        for (const [key, entry] of Object.entries(items)) {
            if (isItemDescriptor(entry)) {
                disabledLookup.set(key, { disabled: entry.disabled });
            }
        }
    }

    // Filter out null values and render options
    return normalizedItems
        .filter((item) => item.value !== null)
        .map((item) => {
            const key = getKey(item.value);
            // When items is an object-map, value is always a string key from
            // Object.entries. When items is an array, disabledLookup is empty.
            const meta =
                typeof item.value === "string"
                    ? disabledLookup.get(item.value)
                    : undefined;

            return (
                <Option key={key} value={item.value} disabled={meta?.disabled}>
                    {item.label}
                </Option>
            );
        });
}

function createOptionKey() {
    const objects = new WeakMap<object, string>();
    const symbols = new Map<symbol, string>();
    let next = 0;
    return (value: unknown): string => {
        if (
            (typeof value === "object" && value !== null) ||
            typeof value === "function"
        ) {
            const existing = objects.get(value);
            if (existing) return existing;
            const key = `object:${next++}`;
            objects.set(value, key);
            return key;
        }
        if (typeof value === "symbol") {
            const existing = symbols.get(value);
            if (existing) return existing;
            const key = `symbol:${next++}`;
            symbols.set(value, key);
            return key;
        }
        return `${typeof value}:${String(value)}`;
    };
}

type SelectPropsGeneric<T, Multiple extends boolean | undefined = false> = Omit<
    SelectBase.Root.Props<T, Multiple>,
    "items"
> &
    KumoSelectVariantsProps & {
        multiple?: Multiple;
        /**
         * A function that returns a `ReactNode` to format the selected value.
         * Only called when a value is selected — use `placeholder` for the empty state.
         * @example
         * ```tsx
         * <Select
         *   placeholder="Select a user..."
         *   renderValue={(user) => user.name}
         * />
         * ```
         */
        renderValue?: (value: Multiple extends true ? T[] : T) => ReactNode;
        className?: string;
        /**
         * Data structure of items rendered in the popup.
         * Accepts a plain object map (`{ key: "Label" }`) or an array of `{ label, value }`.
         *
         * Object-map values can be a `ReactNode` (backward-compatible) **or** a
         * `SelectItemDescriptor` for extra metadata:
         *
         * ```tsx
         * items={{
         *   apple: "Apple",
         *   banana: { label: "Banana", disabled: true, disabledReason: "Out of season" },
         * }}
         * ```
         */
        items?:
            | Record<string, SelectItemValue>
            | ReadonlyArray<{ label: ReactNode; value: T }>;
        /**
         * Label content for the select.
         * When provided, enables the Field wrapper with a visible label.
         * For accessibility without a visible label, use `aria-label` instead.
         */
        label?: ReactNode;
        /**
         * @deprecated Use `aria-label` for hidden labels instead of `label` + `hideLabel={true}`.
         * When `label` is provided without `hideLabel`, the label is now visible by default (matching Input behavior).
         * This prop will be removed in a future version.
         */
        hideLabel?: boolean;
        placeholder?: string;
        loading?: boolean;
        /** Tooltip content to display next to the label via an info icon */
        labelTooltip?: ReactNode;
        /** Helper text displayed below the select */
        description?: ReactNode;
        /** Error message or validation error object */
        error?: string | { message: ReactNode; match: FieldErrorMatch };
        /**
         * Container element for the portal. Use this to render the select inside
         * a Shadow DOM or custom container. Overrides `KumoPortalProvider` context.
         * @default document.body (or KumoPortalProvider container if set)
         */
        container?: PortalContainer;
    };

/**
 * Select component props.
 *
 * **Accessible Name Required:** Select should have one of:
 * 1. `label` prop (recommended) - enables Field wrapper with visible label
 * 2. `aria-label` - for selects without visible label (accessibility-only)
 * 3. `aria-labelledby` - for custom label association
 *
 * @example
 * ```tsx
 * // With visible label (recommended)
 * <Select label="Country" onValueChange={setValue}>
 *   <Select.Option value="us">United States</Select.Option>
 *   <Select.Option value="uk">United Kingdom</Select.Option>
 * </Select>
 *
 * // Without visible label (use aria-label for accessibility)
 * <Select aria-label="Select a country" onValueChange={setValue}>
 *   <Select.Option value="us">United States</Select.Option>
 * </Select>
 * ```
 */
export interface SelectProps {
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
    /** Size of the select trigger. Matches Input component sizes. */
    size?: KumoSelectSize;
    /**
     * Label content for the select.
     * When provided, enables the Field wrapper with a visible label above the select.
     * For accessibility without a visible label, use `aria-label` instead.
     */
    label?: ReactNode;
    /**
     * @deprecated Use `aria-label` for hidden labels instead of `label` + `hideLabel={true}`.
     * When `label` is provided without `hideLabel`, the label is now visible by default (matching Input behavior).
     * This prop will be removed in a future version.
     */
    hideLabel?: boolean;
    /** Placeholder text shown when no value is selected. */
    placeholder?: string;
    /** When `true`, shows a skeleton loader in place of the selected value. */
    loading?: boolean;
    /** Whether the select is disabled. */
    disabled?: boolean;
    /** Whether the select is required. When `false`, shows "(optional)" text. */
    required?: boolean;
    /** Tooltip content displayed next to the label via an info icon. */
    labelTooltip?: ReactNode;
    /** Currently selected value (controlled mode). */
    value?: unknown;
    /** Initial value for uncontrolled mode. */
    defaultValue?: unknown;
    /** Callback fired when the selected value changes. */
    onValueChange?: (value: unknown) => void;
    /** Enable multi-select mode. */
    multiple?: boolean;
    /** `Select.Option` elements to render in the dropdown. */
    children?: ReactNode;
    /** Helper text displayed below the select. */
    description?: ReactNode;
    /** Error message string or validation error object with `match` key. */
    error?: string | { message: ReactNode; match: FieldErrorMatch };
}

/**
 * Select.Option component props.
 */
export interface SelectOptionProps {
    /** The option content. */
    children: ReactNode;
    /** The value associated with this option. */
    value: unknown;
    /** When `true`, the option cannot be selected. */
    disabled?: boolean;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
}

function selectLabelAttributes(
    label: ReactNode,
    hideLabel: boolean | undefined,
    placeholder: string | undefined,
    labelId: string,
    props: Record<string, unknown>,
) {
    const ariaLabel = props["aria-label"] as string | undefined;
    const ariaLabelledby = props["aria-labelledby"] as string | undefined;
    const fallbackLabel = typeof label === "string" ? label : placeholder;
    const useFieldWrapper = Boolean(label && hideLabel !== true);
    const triggerLabelledBy = useFieldWrapper
        ? undefined
        : (ariaLabelledby ?? (label ? labelId : undefined));
    const triggerAriaLabel =
        ariaLabel ?? (!triggerLabelledBy ? fallbackLabel : undefined);
    return { useFieldWrapper, triggerLabelledBy, triggerAriaLabel };
}

/**
 * Dropdown for selecting a value from a list of options.
 * Wraps Base UI Select with Kumo styling and optional Field integration.
 *
 * @example
 * ```tsx
 * <Select label="Fruit" onValueChange={setFruit}>
 *   <Select.Option value="apple">Apple</Select.Option>
 *   <Select.Option value="banana">Banana</Select.Option>
 * </Select>
 * ```
 */
export function Select<T, Multiple extends boolean | undefined = false>({
    children,
    className,
    renderValue,
    label,
    hideLabel,
    placeholder,
    loading,
    size = KUMO_SELECT_DEFAULT_VARIANTS.size,
    labelTooltip,
    description,
    error,
    required,
    container: containerProp,
    ...props
}: SelectPropsGeneric<T, Multiple> & { required?: boolean }) {
    const labelId = useId();
    const [getOptionKey] = useState(createOptionKey);
    const contextContainer = usePortalContainer();
    const container = containerProp ?? contextContainer ?? undefined;
    const { useFieldWrapper, triggerLabelledBy, triggerAriaLabel } =
        selectLabelAttributes(
            label,
            hideLabel,
            placeholder,
            labelId,
            props as Record<string, unknown>,
        );

    // Deprecation warning for hideLabel
    if (process.env.NODE_ENV !== "production" && hideLabel !== undefined) {
        console.warn(
            "[Kumo Select]: `hideLabel` is deprecated. For hidden labels, use `aria-label` instead of `label` + `hideLabel={true}`.\n" +
                "  Migration:\n" +
                '  - For visible labels: <Select label="Country" /> (hideLabel no longer needed)\n' +
                '  - For hidden labels: <Select aria-label="Select a country" /> (remove label and hideLabel)',
        );
    }

    // Normalize items to array format for Base UI compatibility
    // This fixes placeholder not showing with object map items
    const normalizedItems = props.items
        ? normalizeItems(props.items)
        : undefined;

    // Auto-render children from items if no explicit children provided
    const renderedChildren = children
        ? children
        : props.items
          ? renderOptionsFromItems(props.items, getOptionKey)
          : null;

    // Wrap renderValue to handle null values properly:
    // - When value is null, show placeholder (Base UI ignores placeholder when children fn provided)
    // - When value is non-null, call user's renderValue
    const valueChildrenFn = renderValue
        ? (value: unknown) => {
              if (value == null) {
                  // If no placeholder provided, return null to show nothing (same as no renderValue)
                  if (placeholder == null) {
                      return null;
                  }
                  return (
                      <span className="text-kumo-placeholder">
                          {placeholder}
                      </span>
                  );
              }
              // Base UI passes `unknown`; this component's generic tells
              // consumers whether renderValue receives one value or many.
              return renderValue(value as Multiple extends true ? T[] : T);
          }
        : undefined;

    // Exclude Kumo-extended `items` from Base UI spread — we pass `normalizedItems` instead
    const { items: _items, ...baseProps } = props;

    // Use Base UI's Select.Label for accessible naming — avoids the
    // hover/focus coupling that a native <label> (from Field) would cause.
    const showOptional = required === false;
    const selectLabelNode = label ? (
        <SelectBase.Label className="text-kumo-default m-0 text-base font-medium select-none">
            <Label
                showOptional={showOptional}
                tooltip={hideLabel ? undefined : labelTooltip}
                asContent
            >
                {label}
            </Label>
        </SelectBase.Label>
    ) : null;

    const selectControl = (
        <SelectBase.Root
            {...baseProps}
            items={normalizedItems}
            disabled={loading || props.disabled}
        >
            {selectLabelNode}
            <SelectBase.Trigger
                className={cn(
                    selectVariants({ size }),
                    props.disabled && "cursor-not-allowed opacity-50",
                    className,
                )}
                aria-label={triggerAriaLabel}
                aria-labelledby={triggerLabelledBy}
            >
                {loading ? (
                    <SkeletonLine className="w-32" />
                ) : (
                    <SelectBase.Value
                        placeholder={placeholder}
                        className="data-placeholder:text-kumo-placeholder min-w-0 truncate"
                    >
                        {valueChildrenFn}
                    </SelectBase.Value>
                )}
                <SelectBase.Icon
                    className={cn(
                        "flex shrink-0 items-center",
                        triggerIconStyles[size].className,
                    )}
                >
                    <CaretUpDownIcon
                        size={triggerIconStyles[size].iconSize}
                        className="fill-current"
                    />
                </SelectBase.Icon>
            </SelectBase.Trigger>
            <SelectBase.Portal container={container}>
                <SelectBase.Positioner>
                    <SelectBase.Popup
                        className={cn(
                            "flex flex-col",
                            "bg-kumo-base text-kumo-default max-h-(--available-height)",
                            "ring-kumo-line rounded-lg shadow-lg ring",
                            "min-w-[calc(var(--anchor-width)+3px)] py-1.5",
                        )}
                    >
                        <SelectBase.List
                            className={cn(
                                "min-h-0 flex-1 scroll-pt-2 scroll-pb-2 overflow-y-auto overscroll-none",
                            )}
                        >
                            {renderedChildren}
                        </SelectBase.List>
                    </SelectBase.Popup>
                </SelectBase.Positioner>
            </SelectBase.Portal>
        </SelectBase.Root>
    );

    return (
        <SelectFrame
            useFieldWrapper={useFieldWrapper}
            label={label}
            required={required}
            labelTooltip={labelTooltip}
            description={description}
            error={error}
            labelId={labelId}
        >
            {selectControl}
        </SelectFrame>
    );
}

function SelectFrame({
    children,
    useFieldWrapper,
    label,
    required,
    labelTooltip,
    description,
    error,
    labelId,
}: {
    children: ReactNode;
    useFieldWrapper: boolean;
    label: ReactNode;
    required?: boolean;
    labelTooltip?: ReactNode;
    description?: ReactNode;
    error?: string | { message: ReactNode; match: FieldErrorMatch };
    labelId: string;
}) {
    // Use Field wrapper when label is provided and not hidden
    if (useFieldWrapper) {
        return (
            <Field
                label={label}
                required={required}
                labelTooltip={labelTooltip}
                description={description}
                error={
                    error
                        ? typeof error === "string"
                            ? { message: error, match: true }
                            : error
                        : undefined
                }
                hideLabel
            >
                {children}
            </Field>
        );
    }

    // Render with standalone label when label is hidden (sr-only)
    // Still show description/error for accessibility and UX
    const normalizedError = error
        ? typeof error === "string"
            ? { message: error, match: true as const }
            : error
        : undefined;

    return (
        <div className="grid gap-2">
            {label && (
                <span id={labelId} className="sr-only">
                    {label}
                </span>
            )}
            {children}
            {normalizedError ? (
                <span className="text-kumo-danger text-sm">
                    {normalizedError.message}
                </span>
            ) : (
                description && (
                    <span className="text-kumo-subtle text-sm leading-snug">
                        {description}
                    </span>
                )
            )}
        </div>
    );
}

type OptionProps<T> = {
    children: ReactNode;
    value: T;
    /** When `true`, the option cannot be selected. */
    disabled?: boolean;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
};

function Option<T>({ children, value, disabled, className }: OptionProps<T>) {
    return (
        <SelectBase.Item
            value={value}
            disabled={disabled}
            className={cn(
                "group mx-1.5 flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 text-base outline-none",
                "focus-visible:ring-kumo-brand focus-visible:z-50 focus-visible:ring-2 focus-visible:ring-inset",
                "data-highlighted:bg-kumo-tint",
                "data-disabled:pointer-events-none data-disabled:cursor-not-allowed data-disabled:opacity-50",
                className,
            )}
        >
            <SelectBase.ItemText>{children}</SelectBase.ItemText>
            <SelectBase.ItemIndicator>
                <CheckIcon />
            </SelectBase.ItemIndicator>
        </SelectBase.Item>
    );
}

// --- Select.Group ---

type GroupProps = {
    children: ReactNode;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
};

/**
 * Groups related options together with an accessible `role="group"`.
 * Use with `Select.GroupLabel` to provide a visible heading for the group.
 *
 * @example
 * ```tsx
 * <Select.Group>
 *   <Select.GroupLabel>Fruits</Select.GroupLabel>
 *   <Select.Option value="apple">Apple</Select.Option>
 * </Select.Group>
 * ```
 */
const Group = Object.assign(
    ({
        children,
        className,
        ref,
    }: GroupProps & { ref?: Ref<HTMLDivElement> }) => (
        <SelectBase.Group ref={ref} className={cn(className)}>
            {children}
        </SelectBase.Group>
    ),
    { displayName: "Select.Group" },
);

// --- Select.GroupLabel ---

type GroupLabelProps = {
    children: ReactNode;
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
};

/**
 * A visible heading for a `Select.Group`.
 * Automatically associated with its parent group for accessibility.
 *
 * @example
 * ```tsx
 * <Select.Group>
 *   <Select.GroupLabel>Available</Select.GroupLabel>
 *   <Select.Option value="a">Option A</Select.Option>
 * </Select.Group>
 * ```
 */
const GroupLabel = Object.assign(
    ({
        children,
        className,
        ref,
    }: GroupLabelProps & { ref?: Ref<HTMLDivElement> }) => (
        <SelectBase.GroupLabel
            ref={ref}
            className={cn(
                "text-kumo-subtle px-3.5 py-1.5 text-sm font-semibold",
                className,
            )}
        >
            {children}
        </SelectBase.GroupLabel>
    ),
    { displayName: "Select.GroupLabel" },
);

// --- Select.Separator ---

type SeparatorProps = {
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
};

/**
 * A visual divider between option groups.
 *
 * @example
 * ```tsx
 * <Select.Option value="a">Option A</Select.Option>
 * <Select.Separator />
 * <Select.Option value="b">Option B</Select.Option>
 * ```
 */
const Separator = Object.assign(
    ({ className, ref }: SeparatorProps & { ref?: Ref<HTMLDivElement> }) => (
        <SelectBase.Separator
            ref={ref}
            className={cn("bg-kumo-hairline -mx-1 my-1 h-px", className)}
        />
    ),
    { displayName: "Select.Separator" },
);

// --- Assign sub-components ---

Select.Option = Option;
Select.Group = Group;
Select.GroupLabel = GroupLabel;
Select.Separator = Separator;

(Select.Option as { displayName?: string }).displayName = "Select.Option";
