"use client";

import type { Dispatch, RefObject, SetStateAction } from "react";
import {
    useCallback,
    useEffect,
    useEffectEvent,
    useRef,
    useState,
} from "react";
import { toast } from "sonner";
import { useInstanceIdentity } from "@/app/context/instance-config";
import { useDialogUrl } from "@/lib/navigation/use-dialog-url";
import { randomUUID } from "@/lib/random-uuid";
import { useUnsavedChanges } from "@/lib/wealth/use-unsaved-changes";
import {
    createFormChangeTracker,
    formSnapshot,
    useDiscardFeedback,
} from "./discard-feedback";
import { type FormValidation, focusFormError, useAppForm } from "./form-state";

type SaveState =
    | { status: "idle" | "saving" }
    | { status: "failed"; message: string };
type EntrySession = {
    appForm: ReturnType<typeof useAppForm>;
    open: boolean;
    pending: boolean;
    error: string | null;
    session: number;
    currency: string;
    feedback: ReturnType<typeof useDiscardFeedback>;
    saving: RefObject<boolean>;
    setOpen: Dispatch<SetStateAction<boolean>>;
    begin: () => void;
    route: ReturnType<typeof useDialogUrl>;
    requestClose: () => void;
    attachForm: (node: HTMLFormElement | null) => void;
    readCurrency: (element: HTMLFormElement | null) => void;
    submit: ReturnType<
        ReturnType<typeof useAppForm>["methods"]["handleSubmit"]
    >;
};

/** Own one editing session, including retries, navigation protection, and draft reset. */
export const useEntrySession = ({
    dirty,
    trackFormChanges,
    initiallyOpen,
    onOpen,
    onClose,
    onSubmit,
    submitDisabled,
    successMessage,
    validate,
    url,
    returnUrl,
}: {
    dirty: boolean;
    trackFormChanges: boolean;
    initiallyOpen: boolean;
    onOpen?: () => void;
    onClose?: () => void;
    onSubmit: (data: FormData, requestId: string) => Promise<unknown>;
    submitDisabled: boolean;
    successMessage: string;
    validate?: FormValidation;
    url?: string | false;
    returnUrl?: string;
}): EntrySession => {
    const { currency: defaultCurrency } = useInstanceIdentity();

    // Parent-owned drafts must initialise before their uncontrolled fields first mount.
    const [open, setOpen] = useState(initiallyOpen && !onOpen);
    const [saveState, setSaveState] = useState<SaveState>({ status: "idle" });
    const [session, setSession] = useState(0);
    const [currency, setCurrency] = useState(defaultCurrency);
    const sessionCurrency = useRef(defaultCurrency);
    const appForm = useAppForm(validate);
    const { reset } = appForm.methods;
    const saving = useRef(false);
    const submittedSnapshot = useRef<string | null>(null);
    const requestId = useRef("");
    const openedInitially = useRef(false);
    const dismissed = useRef(false);
    const form = useRef<HTMLFormElement | null>(null);
    const formChanged = useRef<ReturnType<
        typeof createFormChangeTracker
    > | null>(null);
    const feedback = useDiscardFeedback();
    const isDirty = () =>
        !dismissed.current &&
        Boolean(
            dirty ||
                (trackFormChanges &&
                    ([...appForm.fields.keys()].some(
                        (name) => appForm.methods.getFieldState(name).isDirty,
                    ) ||
                        (form.current &&
                            formChanged.current?.(appForm.fields)))),
        );

    /** Claim the session once when its trigger, initial props and URL coincide. */
    const activate = useCallback(() => {
        if (requestId.current) return false;

        dismissed.current = false;
        sessionCurrency.current = defaultCurrency;
        requestId.current = randomUUID();
        submittedSnapshot.current = null;
        onOpen?.();

        return true;
    }, [defaultCurrency, onOpen]);

    /** Opens one fresh form after claiming the session for this trigger. */
    const begin = useCallback((): void => {
        if (!activate()) return;

        setCurrency(defaultCurrency);
        reset();
        setSession((value) => value + 1);
        setSaveState({ status: "idle" });
        setOpen(true);
    }, [activate, defaultCurrency, reset]);

    const openInitialSession = useEffectEvent(() => {
        // An initially visible form already has fresh fields and its opening currency.
        if (open) activate();
        else begin();
    });

    useEffect(() => {
        if (!initiallyOpen || openedInitially.current) return;
        openedInitially.current = true;
        openInitialSession();
    }, [initiallyOpen]);
    useUnsavedChanges(isDirty, open, undefined, {
        isBlocked: () => saving.current,
        onBlocked: () => {
            toast.info("Please wait for the save to finish.");
        },
    });

    /** Reads the active form's currency, falling back to the session default. */
    const readCurrency = useCallback(
        (element: HTMLFormElement | null): void => {
            if (!element) return;
            const value = String(
                new FormData(element).get("currency") ??
                    sessionCurrency.current,
            );
            if (/^[A-Z]{3}$/.test(value)) setCurrency(value);
        },
        [],
    );

    /** Records the mounted form and its baseline for measuring unsaved changes. */
    const attachForm = useCallback(
        (node: HTMLFormElement | null): void => {
            form.current = node;
            readCurrency(node);
            if (!node) return;
            formChanged.current = createFormChangeTracker(node);

            // Refresh the baseline after refs for newly mounted fields settle
            queueMicrotask(() => {
                if (form.current === node)
                    formChanged.current = createFormChangeTracker(node);
            });
        },
        [readCurrency],
    );

    /** Stops discard feedback and clears save state before notifying the dialog owner. */
    const closeDialog = (): void => {
        feedback.stop();
        dismissed.current = true;
        requestId.current = "";
        saving.current = false;
        setSaveState({ status: "idle" });
        setOpen(false);
        onClose?.();
    };
    const route = useDialogUrl({
        url,
        returnUrl,
        onOpen: begin,
        onClose: closeDialog,
    });

    /** Closes the editor and returns the browser to the collection URL. */
    const close = (): void => {
        closeDialog();
        route.close();
    };

    /** Keeps a pending save open and confirms discard before closing a dirty editor. */
    const requestClose = (): void => {
        if (saving.current) return;
        if (isDirty() && !window.confirm("Discard your unsaved changes?")) {
            feedback.signal();

            return;
        }
        close();
    };
    const submit = appForm.methods.handleSubmit(
        async () => {
            if (
                dismissed.current ||
                saving.current ||
                submitDisabled ||
                !form.current
            )
                return;
            const submittedForm = form.current;
            const data = new FormData(submittedForm);
            const snapshot = formSnapshot(submittedForm);
            if (
                !requestId.current ||
                (submittedSnapshot.current !== null &&
                    submittedSnapshot.current !== snapshot)
            )
                requestId.current = randomUUID();
            submittedSnapshot.current = snapshot;
            const submissionId = requestId.current;
            const ownsSubmission = () =>
                requestId.current === submissionId &&
                form.current === submittedForm;
            let outcome: SaveState = { status: "idle" };

            saving.current = true;
            setSaveState({ status: "saving" });
            try {
                const promise = Promise.resolve().then(() =>
                    onSubmit(data, submissionId),
                );
                toast.promise(promise, {
                    loading: "Saving…",
                    success: (result) =>
                        result === false ? "No changes saved" : successMessage,
                    error: saveError,
                });
                const result = await promise;
                if (result !== false && ownsSubmission()) {
                    reset();
                    close();
                }
            } catch (failure) {
                outcome = { status: "failed", message: saveError(failure) };
            } finally {
                // A completed save can outlive the route or a replacement form.
                if (ownsSubmission()) {
                    saving.current = false;
                    setSaveState(outcome);
                }
            }
        },
        () => focusFormError(appForm),
    );

    return {
        appForm,
        open,
        pending: saveState.status === "saving",
        error: saveState.status === "failed" ? saveState.message : null,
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
    };
};

const saveError = (failure: unknown) =>
    failure instanceof Error
        ? failure.message
        : "Unable to save. Please try again.";
