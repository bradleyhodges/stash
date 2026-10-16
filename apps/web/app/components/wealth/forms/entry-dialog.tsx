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
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconPlus } from "@tabler/icons-react";
import {
    type ComponentProps,
    createContext,
    type ReactElement,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from "react";
import { toast } from "sonner";
import { useDialogUrl } from "@/lib/navigation/use-dialog-url";
import { useUnsavedChanges } from "@/lib/wealth/use-unsaved-changes";
import { Tabs } from "../shared/view-tabs";
import { FormCurrency } from "./currency-context";
import { formSnapshot, useDiscardFeedback } from "./discard-feedback";
import motionStyles from "./form-motion.module.css";

const NestedDialog = createContext(false);

function EntryDialogBody({
    children,
    className,
    currency,
    error,
    fieldsetClassName,
    hasTabs,
    pending,
    tabsList,
}: {
    children: ReactNode;
    className?: string;
    currency: string;
    error: string | null;
    fieldsetClassName?: string;
    hasTabs: boolean;
    pending: boolean;
    tabsList?: ReactNode;
}) {
    return (
        <div
            className={cn(
                !hasTabs
                    ? "min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
                    : "flex min-h-0 flex-1 flex-col",
                className,
            )}
        >
            {tabsList}

            {/** biome-ignore lint/a11y/useValidAriaRole: fieldsets cannot be flex containers, so this is the next best thing available */}
            <div
                aria-disabled={pending ? "true" : "false"}
                role="fieldset"
                className={cn(
                    !hasTabs
                        ? "space-y-6 disabled:opacity-70"
                        : "flex min-h-0 flex-1 flex-col p-1",
                    fieldsetClassName,
                )}
            >
                <NestedDialog value={true}>
                    <FormCurrency value={currency}>{children}</FormCurrency>
                </NestedDialog>
            </div>

            {error && (
                <p
                    role="alert"
                    className={`${motionStyles.reveal} text-destructive text-sm`}
                >
                    {error}
                </p>
            )}
        </div>
    );
}

/** Detached triggers let a menu unmount while its dialog stays mounted beside it. */
export type EntryDialogControl = Pick<ComponentProps<typeof Dialog>, "handle"> &
    Pick<ComponentProps<typeof DialogContent>, "finalFocus"> & {
        initiallyOpen?: boolean;
        onClose?: () => void;
        url?: string | false;
        returnUrl?: string;
    };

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
    onClose,
    dirty = false,
    trackFormChanges = true,
    successMessage = "Saved",
    handle,
    finalFocus,
    initiallyOpen = false,
    url,
    returnUrl,
    className,
    fieldsetClassName,
    tabsConfig,
    tabsList,
    dialogClassName,
}: {
    title: string | ReactNode;
    description?: ReactNode;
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
    /** Covers controlled state that is not represented by a form control. */
    dirty?: boolean;
    /** Selection dialogs can exclude transient search controls from their dirty state. */
    trackFormChanges?: boolean;
    successMessage?: string;
    className?: string;
    fieldsetClassName?: string;
    tabsConfig?: ComponentProps<typeof Tabs>;
    tabsList?: ReactNode;
    dialogClassName?: string;
} & EntryDialogControl) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const requestId = useRef("");
    const openedInitially = useRef(false);
    const dismissed = useRef(false);
    const popup = useRef<HTMLDivElement>(null);
    const form = useRef<HTMLFormElement | null>(null);
    const initialSnapshot = useRef<string | null>(null);
    const feedback = useDiscardFeedback();
    const nested = useContext(NestedDialog);
    const isDirty = () =>
        !dismissed.current &&
        Boolean(
            dirty ||
                (trackFormChanges &&
                    form.current &&
                    initialSnapshot.current !== null &&
                    formSnapshot(form.current) !== initialSnapshot.current),
        );
    const begin = useCallback(() => {
        dismissed.current = false;
        requestId.current = crypto.randomUUID();
        setError(null);
        onOpen?.();
        setOpen(true);
    }, [onOpen]);
    useEffect(() => {
        if (!initiallyOpen || openedInitially.current) return;
        openedInitially.current = true;
        begin();
    }, [initiallyOpen, begin]);
    useUnsavedChanges(isDirty, open);
    const [currency, setCurrency] = useState("AUD");
    const readCurrency = useCallback((form: HTMLFormElement | null) => {
        if (!form) return;
        const value = String(new FormData(form).get("currency") ?? "AUD");
        if (/^[A-Z]{3}$/.test(value)) setCurrency(value);
    }, []);
    const attachForm = useCallback(
        (node: HTMLFormElement | null) => {
            form.current = node;
            readCurrency(node);
            if (node) {
                initialSnapshot.current = formSnapshot(node);
                queueMicrotask(() => {
                    if (form.current === node)
                        initialSnapshot.current = formSnapshot(node);
                });
            }
        },
        [readCurrency],
    );
    const closeDialog = () => {
        feedback.stop();
        dismissed.current = true;
        setOpen(false);
        onClose?.();
    };
    const route = useDialogUrl({
        url: nested ? false : url,
        returnUrl,
        onOpen: begin,
        onClose: closeDialog,
    });
    const close = () => {
        closeDialog();
        route.close();
    };

    const dialogBody = (
        <EntryDialogBody
            className={className}
            currency={currency}
            error={error}
            fieldsetClassName={fieldsetClassName}
            hasTabs={Boolean(tabsConfig)}
            pending={pending}
            tabsList={tabsList}
        >
            {children}
        </EntryDialogBody>
    );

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
                    route.open();
                    begin();
                    return;
                }
                if (!next && isDirty()) {
                    details.cancel();
                    feedback.signal();
                    return;
                }
                if (!next) {
                    close();
                    return;
                }
                setOpen(next);
            }}
        >
            {!handle && !initiallyOpen && (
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
                className={cn(
                    "flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 motion-reduce:animate-none sm:max-w-2xl",
                    dialogClassName,
                )}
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
                    ref={attachForm}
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
                            const result = await onSubmit(
                                data,
                                requestId.current,
                            );
                            if (result === false) return;
                            close();
                            toast.success(successMessage);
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
                    {tabsConfig ? (
                        <Tabs
                            value={tabsConfig.value}
                            onValueChange={tabsConfig.onValueChange}
                            className="flex min-h-0 flex-1 flex-col overflow-clip"
                        >
                            {dialogBody}
                        </Tabs>
                    ) : (
                        dialogBody
                    )}

                    <DialogFooter className="shrink-0 flex-row justify-end border-kumo-line border-t bg-kumo-tint/30 px-5 py-4 sm:px-6">
                        <Button
                            ref={feedback.button}
                            type="button"
                            variant="secondary"
                            disabled={pending}
                            onClick={close}
                            className={cn(
                                "min-h-10 motion-safe:transition-transform motion-safe:active:scale-[0.96]",
                                feedback.className,
                            )}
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
