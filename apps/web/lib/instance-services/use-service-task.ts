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

/** Sensitive request arguments and downloads never enter a mutation cache. */
export function useServiceTask() {
    const lifetime = useRef<AbortController | null>(null);
    const inFlight = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<SettingsRequestError | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        lifetime.current = controller;

        return () => controller.abort();
    }, []);
    async function run<T>(
        operation: (signal: AbortSignal) => Promise<T>,
    ): Promise<T> {
        if (inFlight.current) throw new ServiceRequestError(409, "busy");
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
    }
    const abort = useCallback(() => lifetime.current?.abort(), []);
    function ensureActive() {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted)
            throw new ServiceRequestError(0, "cancelled");

        return signal;
    }

    return {
        run,
        busy,
        error,
        abort,
        ensureActive,
    };
}

/** A revoked administrator session drops data and drafts; transient failures retain them. */
export function useServiceAccess(
    errors: readonly unknown[],
    abort?: () => void,
    revoked = false,
) {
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
}
