"use client";

import { useMaskito } from "@maskito/react";
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from "@repo/design-system/components/collapsible";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@repo/design-system/components/dialog";
import {
    FieldGroup,
    FieldLegend,
    FieldSet,
} from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { Button } from "@repo/design-system/components/kumo/components/button";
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
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconChevronDown, IconPlus } from "@tabler/icons-react";
import {
    Children,
    type ComponentProps,
    createContext,
    isValidElement,
    type ReactElement,
    type ReactNode,
    useCallback,
    useContext,
    useId,
    useMemo,
    useRef,
    useState,
} from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { numberMask, numericValidity, parseMoney } from "@/lib/maskito";
import { DateInput } from "./date-input";
import motionStyles from "./form-motion.module.css";
import { InfoPopover } from "./info-popover";

const FormCurrency = createContext("AUD");

/** Detached triggers let a menu unmount while its dialog stays mounted beside it. */
export type EntryDialogControl = Pick<ComponentProps<typeof Dialog>, "handle"> &
    Pick<ComponentProps<typeof DialogContent>, "finalFocus">;

/** Keeps a request key stable after a failed save, making a network retry safe. */
export function EntryDialog({
    title,
    description,
    trigger,
    children,
    submitLabel = "Save",
    submitDisabled = false,
    escapeDismissDisabled = false,
    buttonStyle = "primary",
    onSubmit,
    onOpen,
    handle,
    finalFocus,
}: {
    title: string;
    description?: string;
    trigger?: ReactElement;
    children: ReactNode;
    submitLabel?: string;
    submitDisabled?: boolean;
    /** Let an in-progress interaction, such as sorting, consume Escape first. */
    escapeDismissDisabled?: boolean;
    buttonStyle?:
        | "primary"
        | "secondary"
        | "destructive"
        | "secondary-destructive";
    onSubmit: (form: FormData, requestId: string) => Promise<unknown>;
    onOpen?: () => void;
} & EntryDialogControl) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const requestId = useRef("");
    const popup = useRef<HTMLDivElement>(null);
    const [currency, setCurrency] = useState("AUD");
    const readCurrency = useCallback((form: HTMLFormElement | null) => {
        if (!form) return;
        const value = String(new FormData(form).get("currency") ?? "AUD");
        if (/^[A-Z]{3}$/.test(value)) setCurrency(value);
    }, []);
    return (
        <Dialog
            handle={handle}
            open={open}
            onOpenChange={(next, details) => {
                if (pending) return;
                if (
                    !next &&
                    escapeDismissDisabled &&
                    details.reason === "escape-key"
                ) {
                    details.cancel();
                    details.allowPropagation();
                    return;
                }
                if (next && !open) {
                    requestId.current = crypto.randomUUID();
                    setError(null);
                    onOpen?.();
                }
                setOpen(next);
            }}
        >
            {!handle && (
                <DialogTrigger
                    render={
                        trigger ?? (
                            <Button
                                variant="primary"
                                icon={<IconPlus className="size-4" />}
                            >
                                {title}
                            </Button>
                        )
                    }
                />
            )}
            <DialogContent
                ref={popup}
                finalFocus={finalFocus}
                initialFocus={(interaction) => {
                    // Preserve Base UI's touch behaviour: do not open the virtual keyboard.
                    if (interaction === "touch") return true;
                    return (
                        Array.from(
                            popup.current?.querySelectorAll<HTMLElement>(
                                'input:not([type="hidden"]):not([tabindex="-1"]):not(:disabled), textarea:not(:disabled), button[role="combobox"]:not(:disabled)',
                            ) ?? [],
                        ).find(
                            (control) =>
                                !control.closest(
                                    "[hidden], [inert], [data-closed]",
                                ) &&
                                control.getAttribute("aria-hidden") !== "true",
                        ) ?? true
                    );
                }}
                className="flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 motion-reduce:animate-none sm:max-w-2xl"
            >
                <DialogHeader className="shrink-0 border-kumo-line border-b px-5 py-5 pr-12 sm:px-6 sm:pr-12">
                    <DialogTitle className="font-semibold text-[16px]">
                        {title}
                    </DialogTitle>
                    {description && (
                        <DialogDescription>{description}</DialogDescription>
                    )}
                </DialogHeader>
                <form
                    ref={readCurrency}
                    onChange={(event) => readCurrency(event.currentTarget)}
                    aria-busy={pending}
                    onSubmit={async (event) => {
                        event.preventDefault();
                        // React events cross portal boundaries; nested dialogs save independently.
                        event.stopPropagation();
                        if (pending || submitDisabled) return;
                        const data = new FormData(event.currentTarget);
                        setPending(true);
                        setError(null);
                        try {
                            await onSubmit(data, requestId.current);
                            setOpen(false);
                            toast.success("Saved");
                        } catch (failure) {
                            setError(
                                failure instanceof Error
                                    ? failure.message
                                    : "Unable to save. Please try again.",
                            );
                        } finally {
                            setPending(false);
                        }
                    }}
                    className="flex min-h-0 flex-1 flex-col"
                >
                    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
                        <fieldset
                            disabled={pending}
                            className="space-y-6 disabled:opacity-70"
                        >
                            <FormCurrency value={currency}>
                                {children}
                            </FormCurrency>
                        </fieldset>
                        {error && (
                            <p
                                role="alert"
                                className={`${motionStyles.reveal} text-destructive text-sm`}
                            >
                                {error}
                            </p>
                        )}
                    </div>
                    <DialogFooter className="shrink-0 flex-row justify-end border-kumo-line border-t bg-kumo-tint/30 px-5 py-4 sm:px-6">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={pending}
                            onClick={() => setOpen(false)}
                            className="min-h-10 motion-safe:transition-transform motion-safe:active:scale-[0.96]"
                        >
                            Cancel
                        </Button>

                        <Button
                            type="submit"
                            variant={buttonStyle}
                            loading={pending}
                            disabled={submitDisabled}
                            className="min-h-10 min-w-24 justify-center motion-safe:transition-transform motion-safe:active:scale-[0.96]"
                        >
                            {pending ? "Saving…" : submitLabel}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

type FieldControl = { id: string; "aria-describedby"?: string };
type FieldProps = Omit<ComponentProps<typeof Input>, "children"> & {
    onValueChange?: (value: string) => void;
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    containerClassName?: string;
    children?: ReactNode | ((control: FieldControl) => ReactNode);
};

export function Field({
    label,
    hint,
    help,
    showLabel = true,
    icon,
    className,
    containerClassName,
    children,
    id: providedId,
    ...props
}: FieldProps) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const control = { id, "aria-describedby": hint ? `${id}-hint` : undefined };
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

            {icon && icon}

            {children ? (
                typeof children === "function" ? (
                    children(control)
                ) : (
                    children
                )
            ) : props.type === "date" ? (
                <DateInput
                    {...props}
                    {...control}
                    label={label}
                    className={className}
                />
            ) : (
                <Input
                    {...control}
                    className={cn("h-11 text-[16px]!", className)}
                    {...props}
                />
            )}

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
                        "h-11! w-full min-w-0 font-medium text-[16px]! data-placeholder:text-muted-foreground",
                        className,
                    )}
                >
                    {icon && icon}
                    <SelectValue className="text-[16px]" />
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

export function FormGrid({ children }: { children: ReactNode }) {
    return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

/** Semantic groups keep a long form scannable without adding another save step. */
export function FormSection({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    return (
        <FieldSet className="min-w-0 gap-4 border-0 p-0">
            <FieldLegend
                className="mb-3 font-semibold text-[16px]"
                variant="label"
            >
                {title}
            </FieldLegend>
            {description && (
                <p className="text-kumo-subtle text-sm leading-5">
                    {description}
                </p>
            )}
            <FieldGroup className="gap-4">{children}</FieldGroup>
        </FieldSet>
    );
}

/** Keep optional inputs mounted and reveal them before validation moves focus. */
export function OptionalFields({
    title,
    description,
    children,
}: {
    title: string;
    description?: string;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Collapsible
            open={open}
            onOpenChange={setOpen}
            onInvalidCapture={() => flushSync(() => setOpen(true))}
            className={`${motionStyles.disclosure} group rounded-lg border border-kumo-line`}
        >
            <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                <span>
                    <span className="block font-medium text-base">{title}</span>
                    {description && (
                        <span className="mt-1 block text-kumo-subtle text-sm leading-5">
                            {description}
                        </span>
                    )}
                </span>
                <IconChevronDown
                    className="size-4 shrink-0 text-kumo-subtle group-data-open:rotate-180"
                    aria-hidden="true"
                />
            </CollapsibleTrigger>
            <CollapsibleContent
                keepMounted
                className="space-y-4 border-kumo-line border-t p-4"
            >
                {children}
            </CollapsibleContent>
        </Collapsible>
    );
}

export const fieldText = (form: FormData, key: string) =>
    String(form.get(key) ?? "").trim();
export const fieldNumber = (form: FormData, key: string) => {
    const value = fieldText(form, key);
    const number = parseMoney(value);
    if (!value || !Number.isFinite(number))
        throw new Error(
            `Enter a valid ${key.replaceAll(/([A-Z])/g, " $1").toLowerCase()}.`,
        );
    return number;
};

/** Date-only inputs use the browser's local calendar rather than UTC slicing. */
export function today() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function MoneyField({
    allowCents = true,
    currency: explicitCurrency,
    ...props
}: {
    allowCents?: boolean;
    currency?: string;
    children?: ReactNode;
    topLevelClassName?: string;
} & Omit<FieldProps, "children">) {
    const formCurrency = useContext(FormCurrency);
    const currency = explicitCurrency ?? formCurrency;
    const symbol =
        new Intl.NumberFormat("en-AU", { style: "currency", currency })
            .formatToParts(0)
            .find((part) => part.type === "currency")?.value ?? currency;
    return (
        <NumberField
            required
            min={0}
            decimals={allowCents ? 2 : 0}
            prefix={symbol}
            {...props}
        />
    );
}

/** A masked amount can carry a related unit or schedule without losing either label. */
export function NumberField({
    label,
    hint,
    help,
    showLabel,
    containerClassName,
    icon,
    className,
    children,
    topLevelClassName,
    prefix,
    suffix,
    decimals = 2,
    grouped = true,
    min,
    max,
    onInput,
    ...props
}: Omit<FieldProps, "children" | "type"> & {
    children?: ReactNode;
    topLevelClassName?: string;
    prefix?: string;
    suffix?: string;
    decimals?: number;
    grouped?: boolean;
}) {
    const options = useMemo(
        () => numberMask(decimals, grouped),
        [decimals, grouped],
    );
    const maskedRef = useMaskito({ options });
    const inputRef = useCallback(
        (input: HTMLInputElement | null) => {
            maskedRef(input);
            input?.setCustomValidity(
                numericValidity(input.value, label, min, max),
            );
        },
        [maskedRef, label, min, max],
    );
    return (
        <Field
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            containerClassName={containerClassName}
            icon={icon}
            id={props.id}
        >
            {(control) => (
                <div
                    className={cn(
                        "relative flex min-w-0 items-stretch",
                        topLevelClassName,
                    )}
                >
                    <div className="relative min-w-0 flex-1">
                        <Input
                            {...props}
                            {...control}
                            type="text"
                            inputMode={decimals ? "decimal" : "numeric"}
                            className={cn(
                                "peer h-11 text-[16px]! tabular-nums",
                                prefix &&
                                    (prefix.length > 1 ? "ps-14" : "ps-7"),
                                suffix && "pe-14",
                                children &&
                                    "rounded-e-none shadow-none focus-visible:relative focus-visible:z-10",
                                className,
                            )}
                            ref={inputRef}
                            onInput={(event) => {
                                const input = event.currentTarget;
                                input.setCustomValidity(
                                    numericValidity(
                                        input.value,
                                        label,
                                        min,
                                        max,
                                    ),
                                );
                                onInput?.(event);
                            }}
                        />
                        {prefix && (
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-muted-foreground peer-disabled:opacity-50"
                            >
                                {prefix}
                            </span>
                        )}
                        {suffix && (
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 end-0 flex items-center pe-3 text-muted-foreground peer-disabled:opacity-50"
                            >
                                {suffix}
                            </span>
                        )}
                    </div>
                    {children && (
                        <div className="-ms-px max-w-[52%] shrink-0 [&_button]:h-11 [&_button]:rounded-s-none [&_button]:shadow-none [&_select]:h-11 [&_select]:rounded-s-none [&_select]:shadow-none">
                            {children}
                        </div>
                    )}
                </div>
            )}
        </Field>
    );
}

export const inputClassNames = cn(
    "peer relative z-20 flex w-full min-w-0 text-black shadow-xs outline-none transition-[color,border-color,box-shadow,background-color] selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
    "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
    "h-[inherit] rounded-xl border border-slate-300 bg-white transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
    font.inter.className,
);
