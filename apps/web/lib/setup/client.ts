import { proActivationTransportMessage } from "@repo/setup/license";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import type { SetupInput } from "@repo/setup/schema";
import { z } from "zod";

const openStatusSchema = z.object({
    configured: z.literal(false),
    csrfToken: z.string().min(1).max(256),
    defaults: z.object({
        currency: z.string(),
        timezone: z.string(),
        holidaysCountry: z.string(),
        holidaysState: z.string(),
    }),
    redbarkManaged: z.boolean(),
    redbarkConfigured: z.boolean(),
    recoveryAvailable: z.boolean().default(false),
});
const statusSchema = z.discriminatedUnion("configured", [
    z.object({ configured: z.literal(true) }),
    openStatusSchema,
]);
export const provisionSchema = z.object({
    created: z.literal(true),
    pro: z.enum(["active", "needs_attention", "not_requested"]),
});
export type OpenSetupStatus = z.infer<typeof openStatusSchema>;
export type SetupResult = z.infer<typeof provisionSchema>;
const messages = {
    invalid_input: "Check the setup fields and try again.",
    insecure_pro_activation_transport: proActivationTransportMessage,
    credential_recipient_expired:
        "The secure activation request expired. Try again.",
    configured: "This instance is already configured. Sign in to continue.",
    csrf_invalid:
        "Your setup security token expired. Check setup status, then try again.",
    busy: "Another setup request is in progress. Please try again shortly.",
    rate_limited: "Too many setup attempts. Please try again in a minute.",
    redbark_required: "Enter a Redbark API key to continue.",
    redbark_invalid: "The Redbark API key could not be verified.",
    redbark_tls_failed:
        "Stash could not connect securely to Redbark. Check this server’s trusted certificates and TLS proxy settings before retrying.",
    redbark_scopes: "The Redbark API key is missing required permissions.",
    redbark_plan: "Your Redbark account needs API access enabled.",
    unavailable: "Setup is temporarily unavailable. Please try again shortly.",
} as const;
export class SetupRequestError extends Error {
    constructor(
        readonly code: keyof typeof messages,
        readonly status = 0,
    ) {
        super(messages[code]);
    }
}
export function setupMessage(error: unknown) {
    return error instanceof SetupRequestError
        ? error.message
        : messages.unavailable;
}

/** Browser supplies Origin and the HttpOnly cookie; secrets never enter a query cache. */
export async function setupRequest<T>(
    path: string,
    schema: z.ZodType<T>,
    signal: AbortSignal,
    token?: string,
    body?: unknown,
): Promise<T> {
    const response = await fetch(`/_core/setup/${path}`, {
        method: token === undefined ? "GET" : "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(70_000)]),
        ...(token === undefined
            ? {}
            : {
                  headers: {
                      "Content-Type": "application/json",
                      "X-Stash-Setup-Token": token,
                  },
                  body: JSON.stringify(body),
              }),
    });
    if (!response.ok) {
        const data: unknown = await response.json().catch(() => null);
        signal.throwIfAborted();
        const code = z.object({ code: z.string() }).safeParse(data);
        const known =
            code.success && Object.hasOwn(messages, code.data.code)
                ? (code.data.code as keyof typeof messages)
                : "unavailable";
        throw new SetupRequestError(known, response.status);
    }
    const data: unknown = await response.json().catch(() => null);
    signal.throwIfAborted();
    const result = schema.safeParse(data);
    if (!result.success) throw new SetupRequestError("unavailable");

    return result.data;
}
export const readSetupStatus = (signal: AbortSignal) =>
    setupRequest("status", statusSchema, signal);

/** Keep the product key out of the provision request body until it has been sealed. */
export const prepareSetupProvision = async (
    input: SetupInput,
    token: string,
    signal: AbortSignal,
) => {
    if (input.servicesMode === "manual") return input;
    if (!isSecureRecoveryOrigin(location.origin))
        throw new SetupRequestError("insecure_pro_activation_transport", 400);
    const { credentialRecipient, sealCredentials } = await import(
        "@repo/shared/recovery-key-transport.ts"
    );
    signal.throwIfAborted();
    const recipient = await setupRequest(
        "provision/recipient",
        credentialRecipient,
        signal,
        token,
        {},
    );
    const sealed = await sealCredentials(
        "setup-pro",
        recipient,
        input.stashProProductKey,
    );
    signal.throwIfAborted();

    return { ...input, stashProProductKey: sealed };
};

export const validateSetupRedbark = (
    apiKey: string,
    token: string,
    signal: AbortSignal,
) =>
    setupRequest(
        "redbark",
        z.object({ valid: z.literal(true) }),
        signal,
        token,
        { apiKey },
    );
