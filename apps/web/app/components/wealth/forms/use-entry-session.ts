"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useDialogUrl } from "@/lib/navigation/use-dialog-url";
import { useUnsavedChanges } from "@/lib/wealth/use-unsaved-changes";
import { formSnapshot, useDiscardFeedback } from "./discard-feedback";
import { type FormValidation, focusFormError, useAppForm } from "./form-state";

/** Own one editing session, including retries, navigation protection, and draft reset. */
export function useEntrySession({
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
}) {
    const [open, setOpen] = useState(false);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [session, setSession] = useState(0);
    const [currency, setCurrency] = useState("AUD");
    const appForm = useAppForm(validate);
    const { reset } = appForm.methods;
    const saving = useRef(false);
    const submittedSnapshot = useRef<string | null>(null);
    const requestId = useRef("");
    const openedInitially = useRef(false);
    const dismissed = useRef(false);
    const form = useRef<HTMLFormElement | null>(null);
    const initialSnapshot = useRef<string | null>(null);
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
                            initialSnapshot.current !== null &&
                            formSnapshot(form.current) !==
                                initialSnapshot.current))),
        );
    const begin = useCallback(() => {
        dismissed.current = false;
        requestId.current = crypto.randomUUID();
        submittedSnapshot.current = null;
        reset();
        setSession((value) => value + 1);
        setError(null);
        onOpen?.();
        setOpen(true);
    }, [onOpen, reset]);
    useEffect(() => {
        if (!initiallyOpen || openedInitially.current) return;
        openedInitially.current = true;
        begin();
    }, [initiallyOpen, begin]);
    useUnsavedChanges(isDirty, open, undefined, {
        isBlocked: () => saving.current,
        onBlocked: () => {
            toast.info("Please wait for the save to finish.");
        },
    });
    const readCurrency = useCallback((element: HTMLFormElement | null) => {
        if (!element) return;
        const value = String(new FormData(element).get("currency") ?? "AUD");
        if (/^[A-Z]{3}$/.test(value)) setCurrency(value);
    }, []);
    const attachForm = useCallback(
        (node: HTMLFormElement | null) => {
            form.current = node;
            readCurrency(node);
            if (!node) return;
            initialSnapshot.current = formSnapshot(node);
            queueMicrotask(() => {
                if (form.current === node)
                    initialSnapshot.current = formSnapshot(node);
            });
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
        url,
        returnUrl,
        onOpen: begin,
        onClose: closeDialog,
    });
    const close = () => {
        closeDialog();
        route.close();
    };
    const requestClose = () => {
        if (saving.current) return;
        if (isDirty() && !window.confirm("Discard your unsaved changes?")) {
            feedback.signal();
            return;
        }
        close();
    };
    const submit = appForm.methods.handleSubmit(
        async () => {
            if (saving.current || submitDisabled || !form.current) return;
            const data = new FormData(form.current);
            const snapshot = formSnapshot(form.current);
            if (
                submittedSnapshot.current !== null &&
                submittedSnapshot.current !== snapshot
            )
                requestId.current = crypto.randomUUID();
            submittedSnapshot.current = snapshot;
            saving.current = true;
            setPending(true);
            setError(null);
            try {
                const promise = Promise.resolve().then(() =>
                    onSubmit(data, requestId.current),
                );
                toast.promise(promise, {
                    loading: "Saving…",
                    success: (result) =>
                        result === false ? "No changes saved" : successMessage,
                    error: saveError,
                });
                const result = await promise;
                if (result !== false) {
                    saving.current = false;
                    dismissed.current = true;
                    reset();
                    close();
                }
            } catch (failure) {
                setError(saveError(failure));
            } finally {
                saving.current = false;
                setPending(false);
            }
        },
        () => focusFormError(appForm),
    );
    return {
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
    };
}

function saveError(failure: unknown) {
    return failure instanceof Error
        ? failure.message
        : "Unable to save. Please try again.";
}
