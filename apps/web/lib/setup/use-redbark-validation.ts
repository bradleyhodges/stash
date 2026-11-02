"use client";

import { useEffect, useRef, useState } from "react";

import {
    type OpenSetupStatus,
    SetupRequestError,
    setupMessage,
    validateSetupRedbark,
} from "./client";

interface Check {
    phase: "idle" | "checking" | "valid" | "invalid";
    value: string;
    error: string;
}

/** An explicit check approves only its submitted value, and stops on edits or unmount. */
export function useRedbarkValidation(
    value: string,
    status: OpenSetupStatus,
    refreshStatus: (signal: AbortSignal) => Promise<void>,
) {
    const [check, setCheck] = useState<Check>({
        phase: "idle",
        value,
        error: "",
    });
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), [value]);
    function invalidate() {
        request.current?.abort();
        request.current = null;
        setCheck({ phase: "idle", value, error: "" });
    }
    async function validate() {
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setCheck({ phase: "checking", value, error: "" });
        try {
            await validateSetupRedbark(
                status.redbarkManaged ? "" : value,
                status.csrfToken,
                controller.signal,
            );
            if (!controller.signal.aborted)
                setCheck({ phase: "valid", value, error: "" });
        } catch (cause) {
            if (!controller.signal.aborted) {
                const error = await validationFailure(
                    cause,
                    controller.signal,
                    refreshStatus,
                );
                if (!controller.signal.aborted)
                    setCheck({ phase: "invalid", value, error });
            }
        } finally {
            if (request.current === controller) {
                request.current = null;
                if (controller.signal.aborted)
                    setCheck({ phase: "idle", value, error: "" });
            }
        }
    }

    return {
        valid: check.phase === "valid" && check.value === value,
        pending: check.phase === "checking" && check.value === value,
        error: check.value === value ? check.error : "",
        invalidate,
        validate,
    };
}

async function validationFailure(
    cause: unknown,
    signal: AbortSignal,
    refreshStatus: (signal: AbortSignal) => Promise<void>,
) {
    if (!(cause instanceof SetupRequestError) || cause.code !== "csrf_invalid")
        return setupMessage(cause);
    try {
        await refreshStatus(signal);

        return "Your security token was refreshed. Validate your API key again to continue.";
    } catch (error) {
        return setupMessage(error);
    }
}
