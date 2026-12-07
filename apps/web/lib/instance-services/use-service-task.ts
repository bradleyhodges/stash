"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { jobsQueryKey } from "../jobs/client";
import {
    SettingsRequestError,
    settingsAccessDenied,
} from "../notifications/settings-response";
import { servicesQueryKey } from "./client";
import { ServiceRequestError } from "./errors";

interface ServiceTask {
    run: <T>(operation: (signal: AbortSignal) => Promise<T>) => Promise<T>;
    busy: boolean;
    error: SettingsRequestError | null;
    abort: () => void;
    ensureActive: () => AbortSignal;
}

/**
 * Runs private service operations within the mounted settings view's lifetime.
 *
 * @returns Controls that keep request arguments and results out of mutation caches.
 */
export const useServiceTask = (): ServiceTask => {
    const lifetime = useRef<AbortController | null>(null);
    const inFlight = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<SettingsRequestError | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        lifetime.current = controller;

        return () => controller.abort();
    }, []);
    const ensureActive = (): AbortSignal => {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted)
            throw new ServiceRequestError(0, "cancelled");

        return signal;
    };

    /**
     * Runs one service operation and exposes only safe failures to the settings view.
     *
     * @param operation - The private operation bound to the current view's signal.
     *
     * @returns The completed operation's result if the view still has access.
     *
     * @throws {ServiceRequestError} If another task is running, the task is cancelled or it fails.
     */
    const run = async <T>(
        operation: (signal: AbortSignal) => Promise<T>,
    ): Promise<T> => {
        if (inFlight.current) throw new ServiceRequestError(409, "busy");

        // Reserve the operation before any asynchronous work can start another request
        const signal = ensureActive();
        inFlight.current = true;
        setBusy(true);
        setError(null);
        try {
            const result = await operation(signal);
            signal.throwIfAborted();

            return result;
        } catch (cause) {
            if (signal.aborted) throw new ServiceRequestError(0, "cancelled");

            const safe =
                cause instanceof SettingsRequestError
                    ? cause
                    : new ServiceRequestError(0, "unknown");
            setError(safe);
            throw safe;
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const abort = useCallback((): void => lifetime.current?.abort(), []);

    return {
        run,
        busy,
        error,
        abort,
        ensureActive,
    };
};

/**
 * Removes administrator cache entries when access is revoked or the view unmounts.
 *
 * @param errors - Operation errors that may indicate a revoked session or role.
 * @param abort - Optional callback to cancel a private operation on revocation.
 * @param revoked - Whether the view has already recorded a denial.
 *
 * @returns Whether protected settings should be hidden.
 */
export const useServiceAccess = (
    errors: readonly unknown[],
    abort?: () => void,
    revoked: boolean = false,
): boolean => {
    const client = useQueryClient();
    const denied = revoked || errors.some(settingsAccessDenied);
    useEffect(() => {
        if (!denied) return;
        abort?.();
        client.removeQueries({ queryKey: servicesQueryKey });
        client.removeQueries({ queryKey: jobsQueryKey });
    }, [client, denied, abort]);
    useEffect(
        () => () => {
            client.removeQueries({ queryKey: servicesQueryKey });
            client.removeQueries({ queryKey: jobsQueryKey });
        },
        [client],
    );

    return denied;
};
