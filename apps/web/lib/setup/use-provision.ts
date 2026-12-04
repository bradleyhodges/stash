"use client";

import { signIn } from "@repo/auth/client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";

import { type FormSchema, setupPayload } from "@/app/schemas/setup/form";
import { useSetupStore } from "@/app/state/setup";

import {
    type OpenSetupStatus,
    prepareSetupProvision,
    provisionSchema,
    readSetupStatus,
    SetupRequestError,
    type SetupResult,
    setupMessage,
    setupRequest,
} from "./client";

type Phase =
    | "editing"
    | "creating"
    | "checking"
    | "signing-in"
    | "uncertain"
    | "created";
type Outcome = SetupResult["pro"] | "unknown";

/** One transient provisioning attempt. Unknown outcomes are checked before another write. */
export function useSetupProvision(
    initialStatus: OpenSetupStatus,
    form: UseFormReturn<FormSchema>,
) {
    const router = useRouter();
    const [status, setStatus] = useState(initialStatus);
    const [phase, setPhase] = useState<Phase>("editing");
    const [message, setMessage] = useState("");
    const [outcome, setOutcome] = useState<Outcome>("not_requested");
    const [signedIn, setSignedIn] = useState(false);
    const lifetime = useRef<AbortController | null>(null);
    const inFlight = useRef(false);
    useEffect(() => {
        const controller = new AbortController();
        lifetime.current = controller;

        return () => controller.abort();
    }, []);
    function clearSecrets() {
        for (const name of [
            "password",
            "confirmPassword",
            "redbarkApiKey",
            "stashProProductKey",
            "manualServices.coinmarketcapApiKey",
            "manualServices.goldapiApiKey",
            "manualServices.openaiApiKey",
        ] as const)
            form.setValue(name, "");
    }
    function move(step: number) {
        useSetupStore.setState({
            currentStep: step,
            hideFooter: step >= 8,
            hideStepper: step >= 8,
        });
    }
    async function finish(
        values: FormSchema,
        result: Outcome,
        signal: AbortSignal,
    ) {
        const credentials = {
            username: values.username.trim().toLowerCase(),
            password: values.password,
        };
        clearSecrets();
        setOutcome(result);
        setPhase("signing-in");
        move(8);
        const target =
            result === "needs_attention" ||
            (result === "unknown" && values.servicesMode === "stash-pro")
                ? "/settings/application#pro"
                : "/dashboard";
        try {
            const login = await signIn("credentials", {
                ...credentials,
                callbackUrl: target,
                redirect: false,
            });
            signal.throwIfAborted();
            if (!login?.ok || login.error)
                throw new Error("Sign-in unavailable");
            setSignedIn(true);
            setPhase("created");
            move(9);
            setMessage(
                result === "needs_attention"
                    ? "Your account was created. Stash Pro needs attention; review activation in settings."
                    : result === "unknown"
                      ? "This instance is configured and you are signed in. Review your settings to confirm the setup result."
                      : "Your Stash instance is ready.",
            );
            if (result !== "needs_attention" && result !== "unknown")
                router.replace(target);
        } catch {
            if (signal.aborted) return;
            setPhase("created");
            move(9);
            setMessage(
                "This instance is configured. Automatic sign-in could not be completed; sign in with your administrator account. You can review Stash Pro in settings.",
            );
        }
    }
    async function recover(values: FormSchema, signal: AbortSignal) {
        setPhase("checking");
        move(8);
        try {
            const latest = await readSetupStatus(signal);
            if (latest.configured) await finish(values, "unknown", signal);
            else {
                setStatus(latest);
                setPhase("editing");
                move(7);
                setMessage(
                    "No completed setup was found. Review your details and try again; an active request may need a moment to finish.",
                );
            }
        } catch {
            if (signal.aborted) return;
            setPhase("uncertain");
            move(8);
            setMessage(
                "We could not confirm whether setup completed. Check its status before trying again, or sign in if your account was created.",
            );
        }
    }
    /** Prepare the credentials before sending the single request that can create the account. */
    const submit = async (values: FormSchema): Promise<void> => {
        const signal = lifetime.current?.signal;
        if (
            !signal ||
            signal.aborted ||
            inFlight.current ||
            phase !== "editing"
        )
            return;
        inFlight.current = true;
        setMessage("");
        setPhase("creating");
        move(8);
        let submitted = false;
        try {
            const payload = await prepareSetupProvision(
                setupPayload(values),
                status.csrfToken,
                signal,
            );
            signal.throwIfAborted();
            submitted = true;
            const result = await setupRequest(
                "provision",
                provisionSchema,
                signal,
                status.csrfToken,
                payload,
            );
            await finish(values, result.pro, signal);
        } catch (cause) {
            if (signal.aborted) return;
            if (
                cause instanceof SetupRequestError &&
                ["configured", "csrf_invalid"].includes(cause.code)
            )
                return await recover(values, signal);
            const rejected =
                cause instanceof SetupRequestError &&
                cause.status >= 400 &&
                cause.status < 500;
            if (submitted && !rejected) return await recover(values, signal);

            setPhase("editing");
            move(7);
            setMessage(setupMessage(cause));
        } finally {
            inFlight.current = false;
        }
    };
    async function checkStatus() {
        const signal = lifetime.current?.signal;
        if (!signal || signal.aborted || inFlight.current) return;
        inFlight.current = true;
        try {
            await recover(form.getValues(), signal);
        } finally {
            inFlight.current = false;
        }
    }
    async function refreshStatus(signal: AbortSignal) {
        const latest = await readSetupStatus(signal);
        if (latest.configured) {
            clearSecrets();
            setPhase("created");
            move(9);
            setMessage(
                "This instance is already configured. Sign in with your administrator account.",
            );
            router.replace("/auth");
            throw new SetupRequestError("configured", 409);
        }
        setStatus(latest);
    }

    return {
        status,
        phase,
        message,
        outcome,
        signedIn,
        submit,
        checkStatus,
        refreshStatus,
    };
}
