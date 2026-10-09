"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@repo/design-system/components/ui/dialog";
import { Input } from "@repo/design-system/components/ui/input";
import { NativeSelect } from "@repo/design-system/components/ui/native-select";
import { IconPlus } from "@tabler/icons-react";
import {
    type ComponentProps,
    type ReactElement,
    type ReactNode,
    useId,
    useRef,
    useState,
} from "react";
import { toast } from "sonner";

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
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <form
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
                    className="space-y-5"
                >
                    <fieldset
                        disabled={pending}
                        className="space-y-5 disabled:opacity-70"
                    >
                        {children}
                    </fieldset>
                    {error && (
                        <p role="alert" className="text-destructive text-sm">
                            {error}
                        </p>
                    )}
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={pending}
                            onClick={() => setOpen(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            loading={pending}
                        >
                            {submitLabel}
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
    ...props
}: ComponentProps<typeof Input> & { label: string; hint?: string }) {
    const id = useId();
    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className="font-medium text-sm">
                {label}
            </label>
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
    children,
    ...props
}: ComponentProps<typeof NativeSelect> & { label: string; hint?: string }) {
    const id = useId();
    return (
        <div className="space-y-1.5 [&_[data-slot=native-select-wrapper]]:w-full">
            <label htmlFor={id} className="font-medium text-sm">
                {label}
            </label>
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
