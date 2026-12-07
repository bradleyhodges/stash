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
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import { IconPlus } from "@tabler/icons-react";
import {
    type ComponentProps,
    createContext,
    type ReactElement,
    type ReactNode,
    useContext,
    useRef,
} from "react";

import { Tabs } from "../shared/view-tabs";
import { FormCurrency } from "./currency-context";
import motionStyles from "./form-motion.module.css";
import { AppFormProvider, type FormValidation } from "./form-state";
import { useEntrySession } from "./use-entry-session";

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

            <div
                inert={pending}
                aria-disabled={pending ? "true" : "false"}
                role="group"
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
    validate,
    footerAside = undefined,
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
    validate?: FormValidation;
    footerAside?: ReactNode | undefined;
} & EntryDialogControl) {
    const popup = useRef<HTMLDivElement>(null);
    const nested = useContext(NestedDialog);
    const {
        appForm,
        open,
        pending,
        error,
        session,
        currency,
        feedback,
        saving,
        setOpen,
        begin,
        route,
        requestClose,
        attachForm,
        readCurrency,
        submit,
    } = useEntrySession({
        dirty,
        trackFormChanges,
        initiallyOpen,
        onOpen,
        onClose,
        onSubmit,
        submitDisabled,
        successMessage,
        validate,
        url: nested ? false : url,
        returnUrl,
    });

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
        <AppFormProvider form={appForm}>
            <Dialog
                handle={handle}
                open={open}
                onOpenChange={(next, details) => {
                    if (saving.current) {
                        details.cancel();

                        return;
                    }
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
                    if (!next) {
                        details.cancel();
                        requestClose();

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
                                    control.getAttribute("aria-hidden") !==
                                        "true",
                            ) ?? true
                        );
                    }}
                    className={cn(
                        "flex max-h-[90dvh] flex-col gap-0 overflow-clip p-0 motion-reduce:animate-none sm:max-w-2xl",
                        dialogClassName,
                    )}
                >
                    <DialogHeader className="border-kumo-line shrink-0 border-b px-5 py-5 pr-12 sm:px-6 sm:pr-12">
                        <DialogTitle className="text-[16px] font-semibold">
                            {title}
                        </DialogTitle>

                        {description && (
                            <DialogDescription>{description}</DialogDescription>
                        )}
                    </DialogHeader>

                    <form
                        key={session}
                        ref={attachForm}
                        noValidate
                        onChange={(event) => readCurrency(event.currentTarget)}
                        aria-busy={pending}
                        onSubmit={(event) => {
                            // React events cross portal boundaries; nested dialogs save independently.
                            if (
                                event.target !== event.currentTarget ||
                                event.defaultPrevented
                            )
                                return;
                            event.stopPropagation();
                            void submit(event);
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

                        <DialogFooter
                            className={cn(
                                footerAside
                                    ? "sm:justify-between"
                                    : "justify-end",
                                "border-kumo-line bg-kumo-tint/30 w-full shrink-0 flex-row items-center border-t px-5 py-4 sm:px-6",
                            )}
                        >
                            {footerAside}

                            <div className="flex flex-row gap-2">
                                <Button
                                    ref={feedback.button}
                                    type="button"
                                    variant="secondary"
                                    disabled={pending}
                                    onClick={requestClose}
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
                                    className="flex min-h-10 min-w-24 flex-row items-center justify-center gap-1 motion-safe:transition-transform motion-safe:active:scale-[0.96]"
                                >
                                    {pending ? (
                                        <>
                                            <Spinner className="text-kumo-subtle size-3" />
                                            <span>Saving…</span>
                                        </>
                                    ) : (
                                        submitLabel
                                    )}
                                </Button>
                            </div>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </AppFormProvider>
    );
}
