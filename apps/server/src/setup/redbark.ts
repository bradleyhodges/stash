import { configuredFetch } from "@repo/network";
import { tlsErrorCause } from "@repo/network/tls";
import {
    RedbarkApiError,
    RedbarkClient,
    RedbarkClientError,
} from "@repo/redbark";
import { z } from "zod";
import { SetupError } from "./errors.js";

const REDBARK_SETUP_TIMEOUT_MS = 10_000;
const REDBARK_SETUP_MAX_RESPONSE_BYTES = 128 * 1024;

const REQUIRED_REDBARK_SCOPES = [
    "account:read",
    "connections:read",
    "connections:write",
    "data:read",
    "categories:read",
    "events:read",
];

const REDBARK_ACCOUNT_ELIGIBILITY = z.object({
    object: z.literal("account"),
    entitlements: z.object({ api_access: z.boolean() }),
    livemode: z.boolean(),
    key: z.object({ scopes: z.array(z.string().max(100)).max(100) }).nullable(),
});

/**
 * Normalizes a wizard entry to the complete live credential format.
 *
 * @param value - The key with or without its live prefix.
 *
 * @returns The complete live key.
 *
 * @throws {SetupError} If the supplied key has an invalid format.
 */
export const normalizeRedbarkKey = (value: string): string => {
    const trimmed = value.trim();
    const key = trimmed.startsWith("rbk_live_")
        ? trimmed
        : `rbk_live_${trimmed}`;

    if (!/^rbk_live_[A-Za-z0-9]{64,256}$/.test(key))
        throw new SetupError("redbark_invalid");

    return key;
};

/**
 * Verifies that the live credential has API access and the required scopes.
 *
 * @param value - The key selected for setup.
 * @param signal - The request cancellation signal.
 * @param fetcher - The transport used by the Redbark SDK.
 *
 * @returns The normalized key after successful verification.
 *
 * @throws {SetupError} If the key or account is ineligible or verification is unavailable.
 */
export const validateSetupRedbark = async (
    value: string,
    signal: AbortSignal,
    fetcher: typeof fetch = configuredFetch,
): Promise<string> => {
    if (!value.trim()) throw new SetupError("redbark_required");
    const apiKey = normalizeRedbarkKey(value);

    try {
        // Bound the account lookup without retrying provider calls during setup
        const client = new RedbarkClient({
            apiKey,
            timeoutMs: REDBARK_SETUP_TIMEOUT_MS,
            maxRetries: 0,
            maxResponseBytes: REDBARK_SETUP_MAX_RESPONSE_BYTES,
            fetch: fetcher,
        });
        const parsed = REDBARK_ACCOUNT_ELIGIBILITY.safeParse(
            await client.getMe({}, { signal }),
        );
        if (!parsed.success) throw new SetupError("unavailable", 503);

        // Require live API access while allowing additional granted scopes
        const data = parsed.data;
        if (!data.entitlements.api_access || !data.livemode)
            throw new SetupError("redbark_plan");
        const scopes: readonly string[] = data.key?.scopes ?? [];
        if (!REQUIRED_REDBARK_SCOPES.every((scope) => scopes.includes(scope)))
            throw new SetupError("redbark_scopes");

        return apiKey;
    } catch (error) {
        // Preserve public setup failures and map provider errors without exposing credentials
        if (error instanceof SetupError) throw error;
        if (
            error instanceof RedbarkApiError &&
            [401, 403].includes(error.status)
        )
            throw new SetupError("redbark_invalid");
        if (
            error instanceof RedbarkClientError &&
            error.code === "network" &&
            tlsErrorCause(error.cause)
        )
            throw new SetupError("redbark_tls_failed", 503);

        throw new SetupError("unavailable", 503);
    }
};
