"use client";

import { useMaskito } from "@maskito/react";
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
import { NativeSelect } from "@repo/design-system/components/native-select";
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
    type ComponentProps,
    type ReactElement,
    type ReactNode,
    useId,
    useRef,
    useState,
} from "react";
import { toast } from "sonner";
import { maskMoney, maskMoneyNoDecimal, parseMoney } from "@/lib/maskito";
import motionStyles from "./form-motion.module.css";
import { InfoPopover } from "./info-popover";

/** Keeps a request key stable after a failed save, making a network retry safe. */
export function EntryDialog({
    title,
    description,
    trigger,
    children,
    submitLabel = "Save",
    onSubmit,
    onOpen,
}: {
    title: string;
    description: string;
    trigger?: ReactElement;
    children: ReactNode;
    submitLabel?: string;
    onSubmit: (form: FormData, requestId: string) => Promise<unknown>;
    onOpen?: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const requestId = useRef("");
    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (pending) return;
                if (next && !open) {
                    requestId.current = crypto.randomUUID();
                    setError(null);
                    onOpen?.();
                }
                setOpen(next);
            }}
        >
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
            <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
                <DialogHeader className="shrink-0 border-kumo-line border-b px-5 py-5 pr-12 sm:px-6 sm:pr-12">
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <form
                    aria-busy={pending}
                    onInvalidCapture={(event) => {
                        // Reveal optional controls before native validation focuses them.
                        if (!(event.target instanceof HTMLElement)) return;
                        let disclosure = event.target.closest("details");
                        while (disclosure) {
                            disclosure.open = true;
                            disclosure =
                                disclosure.parentElement?.closest("details") ??
                                null;
                        }
                    }}
                    onSubmit={async (event) => {
                        event.preventDefault();
                        if (pending) return;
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
                    className="flex min-h-0 flex-col"
                >
                    <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
                        <fieldset
                            disabled={pending}
                            className="space-y-5 disabled:opacity-70"
                        >
                            {children}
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
                            variant="primary"
                            loading={pending}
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

export function Field({
    label,
    hint,
    help,
    showLabel = true,
    icon,
    className,
    containerClassName,
    ...props
}: ComponentProps<typeof Input> & {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    className?: string;
    containerClassName?: string;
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
                    showLabel ? "min-h-3" : "h-0!",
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

            <Input
                id={id}
                aria-describedby={hint ? `${id}-hint` : undefined}
                className={className}
                {...props}
            />

            {hint && (
                <p
                    id={`${id}-hint`}
                    className="text-kumo-subtle text-xs leading-5"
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
type ListSelectFieldProps = ComponentProps<typeof Select> &
    SelectFieldHelp & {
        groupLabel?: string;
        items: { label: string; value: string }[];
    };
type NativeSelectFieldProps = ComponentProps<typeof NativeSelect> &
    SelectFieldHelp & { items?: never };

/** Keep native form controls compatible while list-based fields adopt the new Select API. */
export function SelectField(
    props: ListSelectFieldProps | NativeSelectFieldProps,
) {
    return props.items ? (
        <ListSelectField {...props} />
    ) : (
        <NativeSelectField {...(props as NativeSelectFieldProps)} />
    );
}

function NativeSelectField({
    label,
    hint,
    help,
    showLabel = true,
    children,
    ...props
}: NativeSelectFieldProps) {
    const id = useId();
    return (
        <div className="space-y-1.5 [&_[data-slot=native-select-wrapper]]:w-full">
            <div
                className={cn(
                    "flex items-center gap-1",
                    showLabel ? "min-h-3" : "h-0",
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
            <NativeSelect
                id={id}
                aria-describedby={hint ? `${id}-hint` : undefined}
                {...props}
            >
                {children}
            </NativeSelect>
            {hint && (
                <p
                    id={`${id}-hint`}
                    className="text-kumo-subtle text-xs leading-5"
                >
                    {hint}
                </p>
            )}
        </div>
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
}: ComponentProps<typeof Select> & {
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    groupLabel?: string;
    replacePlaceholderValue?: string;
    items: { label: string; value: string }[];
    containerClassName?: string;
    className?: string;
}) {
    const id = useId();

    const valueChangeHandler: SelectRootProps<unknown>["onValueChange"] = (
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
                "[&_[data-slot=native-select-wrapper]]:w-full",
                showLabel && "space-y-1.5",
                containerClassName,
            )}
        >
            <div
                className={cn(
                    "flex items-center gap-1",
                    showLabel ? "min-h-3" : "h-0!",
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

            <Select
                id={id}
                aria-describedby={hint ? `${id}-hint` : undefined}
                items={items}
                onValueChange={valueChangeHandler}
                {...props}
            >
                <SelectTrigger
                    className={cn(
                        "w-full max-w-48 font-semibold text-base data-placeholder:font-medium! data-placeholder:text-gray-500",
                        className,
                    )}
                >
                    {icon && icon}
                    <SelectValue className="text-base" />
                </SelectTrigger>

                <SelectContent>
                    {groupLabel ? (
                        <SelectGroup>
                            <SelectLabel>{groupLabel}</SelectLabel>

                            {items.map((item) => (
                                <SelectItem
                                    key={`${id}-${item.value}`}
                                    value={item.value}
                                >
                                    {item.label}
                                </SelectItem>
                            ))}
                        </SelectGroup>
                    ) : (
                        items.map((item) => (
                            <SelectItem
                                key={`${id}-${item.value}`}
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
                    className="text-kumo-subtle text-xs leading-5"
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
        <FieldSet className="min-w-0 gap-3 border-0 p-0">
            <FieldLegend className="mb-0 text-sm" variant="label">
                {title}
            </FieldLegend>
            {description && (
                <p className="text-kumo-subtle text-xs leading-5">
                    {description}
                </p>
            )}
            <FieldGroup className="gap-4">{children}</FieldGroup>
        </FieldSet>
    );
}

/** Native disclosure retains successful form controls while collapsed. */
export function OptionalFields({
    title,
    description,
    children,
}: {
    title: string;
    description: string;
    children: ReactNode;
}) {
    return (
        <details
            className={`${motionStyles.disclosure} group rounded-lg border border-kumo-line`}
        >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                <span>
                    <span className="block font-medium text-sm">{title}</span>
                    <span className="mt-1 block text-kumo-subtle text-xs leading-5">
                        {description}
                    </span>
                </span>
                <IconChevronDown
                    className="size-4 shrink-0 text-kumo-subtle group-open:rotate-180"
                    aria-hidden="true"
                />
            </summary>
            <div className="space-y-4 border-kumo-line border-t p-4">
                {children}
            </div>
        </details>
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
    ...props
}: { allowCents?: boolean } & ComponentProps<typeof Field>) {
    const inputRef = useMaskito({
        options: allowCents ? maskMoney : maskMoneyNoDecimal,
    });

    return (
        <Field
            type="text"
            inputMode="decimal"
            required
            {...props}
            ref={inputRef}
        />
    );
}

export const inputClassNames = cn(
    "peer relative z-20 flex w-full min-w-0 text-black shadow-xs outline-none transition-[color,border-color,box-shadow,background-color] selection:bg-primary selection:text-primary-foreground file:inline-flex file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-slate-300/80 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
    "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring",
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
    "h-[inherit] rounded-xl border border-slate-300 bg-white transition-[border-color,box-shadow,background-color] duration-200 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
    font.inter.className,
);
