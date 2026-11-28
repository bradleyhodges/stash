"use client";

import {
    type RecoveryInput,
    type RecoveryStatus,
    recoveryFinished,
} from "@repo/setup/recovery";
import { useCallback, useEffect, useRef, useState } from "react";

import {
    beginRecovery,
    cancelRecovery,
    RecoveryRequestError,
    readRecoveryStatus,
    recoveryMessage,
    uploadRecovery,
} from "./recovery-client";

type StatusObservation = {
    generation: number;
    progressVersion: number;
} & ({ operation: RecoveryStatus | null } | { error: unknown });

/** Observe one browser-owned recovery without persisting credentials or file contents. */
export const useRecovery = () => {
    const [operation, setOperation] = useState<RecoveryStatus | null>(null);
    const [checking, setChecking] = useState(true);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);
    const lifetime = useRef<AbortController | null>(null);
    const upload = useRef<AbortController | null>(null);
    const generation = useRef(0);
    const inFlight = useRef(false);
    const cancelling = useRef(false);
    const current = useRef<RecoveryStatus | null>(null);
    const progressVersion = useRef(0);
    const statusRead = useRef<Promise<StatusObservation> | null>(null);

    /** Share one pending read and date both success and failure against the last mutation. */
    const read = useCallback(
        (signal: AbortSignal): Promise<StatusObservation> => {
            if (statusRead.current) return statusRead.current;

            const version = {
                generation: generation.current,
                progressVersion: progressVersion.current,
            };
            const pending = readRecoveryStatus(signal)
                .then(
                    (result) => ({ ...version, ...result }),
                    (error: unknown) => ({ ...version, error }),
                )
                .finally(() => {
                    if (statusRead.current === pending)
                        statusRead.current = null;
                });
            statusRead.current = pending;

            return pending;
        },
        [],
    );

    /** Reject reads that predate a new attempt or its latest confirmed mutation. */
    const isCurrent = useCallback(
        (result: StatusObservation): boolean =>
            result.generation === generation.current &&
            result.progressVersion === progressVersion.current,
        [],
    );

    /** Retain known progress if access is lost or an older response reverses a terminal phase. */
    const accept = useCallback(
        (status: RecoveryStatus | null, mutation = false): void => {
            const previous = current.current;
            if (previous && !status && !recoveryFinished(previous))
                throw new RecoveryRequestError("access_denied", 403);
            if (
                previous &&
                status &&
                previous.id === status.id &&
                recoveryFinished(previous) &&
                !recoveryFinished(status)
            )
                return;

            if (mutation) progressVersion.current++;
            current.current = status;
            setOperation(status);
        },
        [],
    );

    /** Apply a current status read and resolve uncertain writes only when the caller has sufficient evidence. */
    const checkStatus = useCallback(
        async (
            signal: AbortSignal,
            reason: "poll" | "refresh" | "reconcile",
        ): Promise<void> => {
            const attempt = generation.current;
            let result = await read(signal);

            // A manual check or lost response needs a fresh observation if a mutation overtook the first read.
            if (reason === "reconcile" && attempt !== generation.current)
                return;
            if (reason !== "poll" && !signal.aborted && !isCurrent(result))
                result = await read(signal);
            if (signal.aborted || !isCurrent(result)) return;

            try {
                if ("error" in result) throw result.error;
                accept(result.operation);
                if (reason !== "reconcile") setError("");
                if (
                    reason === "refresh" ||
                    (reason === "reconcile" && result.operation)
                )
                    setUncertain(false);
            } catch (cause) {
                // Keep the original admission error until the user explicitly checks the service again.
                if (reason !== "reconcile") setError(recoveryMessage(cause));
            }
        },
        [accept, isCurrent, read],
    );

    // Each mounted recovery owns its requests. A remount starts with a fresh status check.
    useEffect(() => {
        const controller = new AbortController();
        lifetime.current = controller;
        void checkStatus(controller.signal, "poll").finally(() => {
            if (!controller.signal.aborted) setChecking(false);
        });

        return () => {
            controller.abort();
            lifetime.current = null;
            statusRead.current = null;
        };
    }, [checkStatus]);

    // Each confirmed status restarts the polling delay. A pending manual or automatic check already owns the read.
    useEffect(() => {
        const signal = lifetime.current?.signal;
        if (!operation || recoveryFinished(operation) || !signal) return;

        const timer = setInterval(() => {
            if (!statusRead.current) void checkStatus(signal, "poll");
        }, 2000);

        return () => clearInterval(timer);
    }, [operation, checkStatus]);

    /** An explicit refresh resolves uncertain request outcomes before another attempt. */
    const refresh = async (): Promise<void> => {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted) return;

        setChecking(true);
        try {
            await checkStatus(signal, "refresh");
        } finally {
            if (!signal.aborted) setChecking(false);
        }
    };

    /** Stream the archive with cancellation available both to the user and on unmount. */
    const transfer = async (
        file: File,
        signal: AbortSignal,
    ): Promise<RecoveryStatus> => {
        const controller = new AbortController();
        upload.current = controller;
        try {
            return await uploadRecovery(
                file,
                AbortSignal.any([signal, controller.signal]),
            );
        } finally {
            if (upload.current === controller) upload.current = null;
        }
    };

    /** Admit a recovery once and reconcile lost responses with the cookie-owned operation. */
    const start = async (
        input: RecoveryInput,
        token: string,
        file: File | undefined,
        admitted: () => void,
    ): Promise<void> => {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted || inFlight.current || cancelling.current)
            return;

        // A status check can discover an existing restore while the form is reading a key file.
        const previous = current.current;
        if (
            previous &&
            !recoveryFinished(previous) &&
            previous.phase !== "awaiting_upload"
        )
            return;
        inFlight.current = true;
        const attempt = ++generation.current;
        setWorking(true);
        setError("");
        setUncertain(false);
        try {
            const status =
                previous?.phase === "awaiting_upload"
                    ? previous
                    : await beginRecovery(input, token, signal);
            if (attempt !== generation.current || signal.aborted) return;
            accept(status, true);
            admitted();

            if (
                status.source === "upload" &&
                status.phase === "awaiting_upload" &&
                file
            ) {
                if (status.totalBytes !== file.size)
                    throw new Error("Archive size changed");
                const uploaded = await transfer(file, signal);
                if (attempt === generation.current && !signal.aborted)
                    accept(uploaded, true);
            }
        } catch (cause) {
            if (attempt !== generation.current || signal.aborted) return;

            setError(recoveryMessage(cause));
            setUncertain(
                !(cause instanceof RecoveryRequestError) ||
                    cause.status === 0 ||
                    cause.status >= 500,
            );
            await checkStatus(signal, "reconcile");
        } finally {
            inFlight.current = false;
            // A newer cancellation owns the working indicator once it changes the generation.
            if (attempt === generation.current && !signal.aborted)
                // react-doctor-disable-next-line no-loading-flag-reset-outside-finally
                setWorking(false);
        }
    };

    /** Abort the browser transfer and display the cancellation outcome confirmed by the service. */
    const cancel = async (): Promise<void> => {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted || cancelling.current) return;

        cancelling.current = true;
        ++generation.current;
        upload.current?.abort();
        setWorking(true);
        setError("");
        try {
            const result = await cancelRecovery(signal);
            if (!signal.aborted) accept(result, true);
        } catch (cause) {
            if (!signal.aborted) setError(recoveryMessage(cause));
        } finally {
            cancelling.current = false;
            // The operation's lifetime may have ended while the request was pending.
            // react-doctor-disable-next-line no-loading-flag-reset-outside-finally
            if (!signal.aborted) setWorking(false);
        }
    };

    return {
        operation,
        checking,
        working,
        error,
        uncertain,
        start,
        cancel,
        refresh,
    };
};
