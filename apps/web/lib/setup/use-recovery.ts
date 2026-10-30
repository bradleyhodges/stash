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

/** One browser-owned recovery; polling never stores keys in global or query state. */
export const useRecovery = (enabled: boolean) => {
    const [operation, setOperation] = useState<RecoveryStatus | null>(null);
    const [checking, setChecking] = useState(enabled);
    const [working, setWorking] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);
    const lifetime = useRef<AbortController | null>(null);
    const upload = useRef<AbortController | null>(null);
    const generation = useRef(0);
    const inFlight = useRef(false);
    const cancelling = useRef(false);
    const current = useRef<RecoveryStatus | null>(null);
    const schedulePoll = useRef<(() => void) | null>(null);
    const progressVersion = useRef(0);
    const statusRead = useRef<Promise<{
        operation: RecoveryStatus | null;
        generation: number;
        progressVersion: number;
    }> | null>(null);

    /** Polls and manual checks share one request, tagged with the action state it observed. */
    const read = useCallback((signal: AbortSignal) => {
        if (statusRead.current) return statusRead.current;
        const version = generation.current;
        const progress = progressVersion.current;
        const pending = readRecoveryStatus(signal)
            .then((result) => ({
                ...result,
                generation: version,
                progressVersion: progress,
            }))
            .finally(() => {
                if (statusRead.current === pending) statusRead.current = null;
            });
        statusRead.current = pending;
        return pending;
    }, []);

    /** A completed mutation is newer than any status request that began before it. */
    const isCurrent = useCallback(
        (result: { generation: number; progressVersion: number }): boolean =>
            result.generation === generation.current &&
            result.progressVersion === progressVersion.current,
        [],
    );

    /** Keep the polling loop's latest snapshot without restarting it on every byte update. */
    const accept = useCallback(
        (status: RecoveryStatus | null, mutation = false): void => {
            if (
                status === null &&
                current.current &&
                !recoveryFinished(current.current)
            )
                throw new RecoveryRequestError("access_denied", 403);
            if (
                status !== null &&
                status.id === current.current?.id &&
                current.current &&
                recoveryFinished(current.current) &&
                !recoveryFinished(status)
            )
                return;
            if (mutation) progressVersion.current++;
            current.current = status;
            setOperation(status);
        },
        [],
    );
    useEffect(() => {
        if (!enabled) return;
        const controller = new AbortController();
        lifetime.current = controller;
        let timer: ReturnType<typeof setTimeout>;
        const schedule = (): void => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                void poll();
            }, 2000);
        };
        const poll = async (): Promise<void> => {
            const version = generation.current;
            try {
                const result = await read(controller.signal);
                if (controller.signal.aborted || !isCurrent(result)) return;
                accept(result.operation);
                setError("");
            } catch (cause) {
                if (
                    !controller.signal.aborted &&
                    version === generation.current
                )
                    setError(recoveryMessage(cause));
            } finally {
                if (!controller.signal.aborted) {
                    setChecking(false);
                    const status = current.current;
                    if (status && !recoveryFinished(status)) schedule();
                }
            }
        };
        schedulePoll.current = schedule;
        void poll();
        return () => {
            controller.abort();
            upload.current?.abort();
            clearTimeout(timer);
            lifetime.current = null;
            schedulePoll.current = null;
            statusRead.current = null;
        };
    }, [accept, enabled, isCurrent, read]);

    /** An explicit refresh resolves uncertain request outcomes before another attempt. */
    const refresh = async (): Promise<void> => {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted) return;
        setChecking(true);
        try {
            let result = await read(signal);
            if (!isCurrent(result)) result = await read(signal);
            if (signal.aborted || !isCurrent(result)) return;
            accept(result.operation);
            setError("");
            setUncertain(false);
            if (result.operation && !recoveryFinished(result.operation))
                schedulePoll.current?.();
        } catch (cause) {
            if (!signal.aborted) setError(recoveryMessage(cause));
        } finally {
            if (!signal.aborted) setChecking(false);
        }
    };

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

    /** Admission returns before long-running work; lost responses are resolved by the cookie-owned status. */
    const start = async (
        input: RecoveryInput,
        token: string,
        file: File | undefined,
        admitted: () => void,
    ): Promise<void> => {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted || inFlight.current) return;
        inFlight.current = true;
        const attempt = ++generation.current;
        setWorking(true);
        setError("");
        setUncertain(false);
        try {
            const previous = current.current;
            const status =
                previous?.phase === "awaiting_upload"
                    ? previous
                    : await beginRecovery(input, token, signal);
            if (attempt !== generation.current || signal.aborted) return;
            accept(status, true);
            admitted();
            schedulePoll.current?.();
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
            if (attempt === generation.current && !signal.aborted) {
                setError(recoveryMessage(cause));
                const unknown =
                    !(cause instanceof RecoveryRequestError) ||
                    cause.status === 0 ||
                    cause.status >= 500;
                setUncertain(unknown);
                try {
                    let result = await read(signal);
                    if (!isCurrent(result)) result = await read(signal);
                    if (signal.aborted || attempt !== generation.current)
                        return;
                    if (!isCurrent(result)) return;
                    const status = result.operation;
                    accept(status);
                    if (status) {
                        setUncertain(false);
                        if (!recoveryFinished(status)) schedulePoll.current?.();
                    }
                } catch {
                    /* Retain the last confirmed progress until an explicit refresh succeeds. */
                }
            }
        } finally {
            if (attempt === generation.current && !signal.aborted)
                setWorking(false);
            inFlight.current = false;
        }
    };

    /** Abort an active browser transfer, then display the service's actual cancellation outcome. */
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
            accept(result, true);
            if (!recoveryFinished(result)) schedulePoll.current?.();
        } catch (cause) {
            if (!signal.aborted) setError(recoveryMessage(cause));
        } finally {
            cancelling.current = false;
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
