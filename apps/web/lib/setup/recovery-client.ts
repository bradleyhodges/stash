import {
    isSecureRecoveryOrigin,
    type RecoveryErrorCode,
    type RecoveryInput,
    recoveryPollSchema,
    recoveryStatusSchema,
    recoveryTransportMessage,
} from "@repo/setup/recovery";
import { recoveryKeyFile } from "@repo/shared/backup-integrity.ts";
import { z } from "zod";

const messages: Record<
    | RecoveryErrorCode
    | "csrf_invalid"
    | "rate_limited"
    | "recipient_unavailable",
    string
> = {
    invalid_input: "Check the backup and recovery key, then try again.",
    insecure_recovery_transport: recoveryTransportMessage,
    recovery_recipient_expired:
        "The secure restore request expired. Try starting the restore again.",
    recipient_unavailable:
        "Stash could not prepare a secure restore. Try again.",
    configured: "This instance already has an account. Sign in to continue.",
    busy: "Another recovery is in progress. Check its progress before trying again.",
    unavailable:
        "We could not confirm recovery progress. Check its status before trying again.",
    invalid_backup:
        "This backup could not be verified. Choose a complete Stash backup.",
    wrong_key:
        "The recovery key could not unlock this backup. Choose the matching key.",
    no_backup: "No current Stash Pro backup is available for this product key.",
    pro_unavailable:
        "Stash Pro could not provide this backup. Check your product key and try again.",
    pro_tls_failed:
        "Stash could not connect securely to Pro. Check this server's trusted certificates and TLS proxy settings before retrying.",
    access_denied:
        "This browser cannot access that recovery. Return to setup to start again.",
    too_large: "The backup exceeds the 16 GB upload limit.",
    storage_unavailable:
        "Stash could not prepare storage for this backup. Check available space and try again.",
    cancelled: "Recovery was cancelled.",
    recovery_required:
        "Recovery needs attention before Stash can reopen. Keep this page open and contact your instance administrator.",
    csrf_invalid:
        "Your setup security token expired. Refresh setup access, then try again.",
    rate_limited: "Too many requests. Please wait a minute and try again.",
};
export class RecoveryRequestError extends Error {
    constructor(
        readonly code: keyof typeof messages,
        readonly status = 0,
        readonly outcomeUncertain = status === 0 || status >= 500,
    ) {
        super(messages[code]);
    }
}

/** Never render server error strings or submitted secrets. */
export const recoveryMessage = (error: unknown): string =>
    error instanceof RecoveryRequestError
        ? error.message
        : messages.unavailable;
export const recoveryFailureMessage = (code?: RecoveryErrorCode): string =>
    messages[code ?? "unavailable"];

/** Decode a response body once, preserving cancellation while treating malformed JSON as invalid input. */
const readResponseBody = async (
    response: Response,
    signal: AbortSignal,
): Promise<unknown> => {
    const data: unknown = await response.json().catch(() => null);
    signal.throwIfAborted();

    return data;
};

/** Request bodies stay transient and operation access is carried only by HttpOnly cookies. */
const requestRecovery = async <T>(
    path: string,
    schema: z.ZodType<T>,
    signal: AbortSignal,
    init: RequestInit = {},
): Promise<T> => {
    if (
        (path === "recipient" || path === "begin" || path === "upload") &&
        typeof location !== "undefined" &&
        !isSecureRecoveryOrigin(location.origin)
    )
        throw new RecoveryRequestError("insecure_recovery_transport");

    const response = await fetch(`/_core/setup/recovery/${path}`, {
        ...init,
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(path === "upload" ? 2 * 60 * 60_000 : 30_000),
        ]),
    });
    if (!response.ok) {
        const data = await readResponseBody(response, signal);
        const parsed = z.object({ code: z.string() }).safeParse(data);
        const code =
            parsed.success && Object.hasOwn(messages, parsed.data.code)
                ? (parsed.data.code as keyof typeof messages)
                : "unavailable";
        throw new RecoveryRequestError(code, response.status);
    }
    const parsed = schema.safeParse(await readResponseBody(response, signal));
    if (!parsed.success) throw new RecoveryRequestError("unavailable");
    return parsed.data;
};

export const readRecoveryStatus = (signal: AbortSignal) =>
    requestRecovery("status", recoveryPollSchema, signal);
/** Obtain a fresh server recipient before sending any restore credentials. */
export const beginRecovery = async (
    input: RecoveryInput,
    token: string,
    signal: AbortSignal,
) => {
    const prepare = async () => {
        const { recoveryStartRecipient, sealRecoveryStart } = await import(
            "@repo/shared/recovery-key-transport.ts"
        );
        signal.throwIfAborted();
        const recipient = await requestRecovery(
            "recipient",
            recoveryStartRecipient,
            signal,
            {
                method: "POST",
                headers: { "X-Stash-Setup-Token": token },
            },
        );
        signal.throwIfAborted();
        return sealRecoveryStart(recipient, input);
    };
    const sealed = await prepare().catch((error: unknown) => {
        // Before admission there is no possible write for the browser to reconcile.
        signal.throwIfAborted();
        if (
            error instanceof RecoveryRequestError &&
            error.code !== "unavailable"
        )
            throw new RecoveryRequestError(error.code, error.status, false);
        throw new RecoveryRequestError("recipient_unavailable", 0, false);
    });
    signal.throwIfAborted();

    return requestRecovery("begin", recoveryStatusSchema, signal, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Stash-Setup-Token": token,
        },
        body: JSON.stringify(sealed),
    });
};
/** File bodies stream through the browser; never read an archive into an ArrayBuffer or JSON. */
export const uploadRecovery = (file: File, signal: AbortSignal) =>
    requestRecovery("upload", recoveryStatusSchema, signal, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
    });
export const cancelRecovery = (signal: AbortSignal) =>
    requestRecovery("cancel", recoveryStatusSchema, signal, { method: "POST" });

/** Decode only the small downloaded recovery-key file; no archive bytes are buffered. */
export const readRecoveryKey = async (
    file: File | undefined,
): Promise<string> => {
    if (!file) return "";
    if (file.size > 32_768) throw new RecoveryRequestError("invalid_input");
    try {
        return recoveryKeyFile.parse(JSON.parse(await file.text())).key;
    } catch {
        throw new RecoveryRequestError("invalid_input");
    }
};
