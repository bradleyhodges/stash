"use client";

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
    ...props
}: ComponentProps<typeof Input> & {
    label: string;
    hint?: string;
    help?: string;
}) {
    const id = useId();
    return (
        <div className="space-y-1.5">
            <div className="flex min-h-7 items-center gap-1">
                <label htmlFor={id} className="font-medium text-sm">
                    {label}
                </label>
                {help && <InfoPopover title={label}>{help}</InfoPopover>}
            </div>
            <Input
                id={id}
                aria-describedby={hint ? `${id}-hint` : undefined}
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

export function SelectField({
    label,
    hint,
    help,
    children,
    ...props
}: ComponentProps<typeof NativeSelect> & {
    label: string;
    hint?: string;
    help?: string;
}) {
    const id = useId();
    return (
        <div className="space-y-1.5 [&_[data-slot=native-select-wrapper]]:w-full">
            <div className="flex min-h-7 items-center gap-1">
                <label htmlFor={id} className="font-medium text-sm">
                    {label}
                </label>
                {help && <InfoPopover title={label}>{help}</InfoPopover>}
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
    if (!value || !Number.isFinite(Number(value)))
        throw new Error(
            `Enter a valid ${key.replaceAll(/([A-Z])/g, " $1").toLowerCase()}.`,
        );
    return Number(value);
};

/** Date-only inputs use the browser's local calendar rather than UTC slicing. */
export function today() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function MoneyField(props: ComponentProps<typeof Field>) {
    return (
        <Field
            type="number"
            min="0"
            max="999999999999"
            step="0.01"
            inputMode="decimal"
            required
            {...props}
        />
    );
}
