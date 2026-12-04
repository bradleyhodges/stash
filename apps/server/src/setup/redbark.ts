import { configuredFetch } from "@repo/network";
import { fetchTlsErrorCause } from "@repo/network/dispatcher";
import {
    RedbarkApiError,
    RedbarkClient,
    RedbarkClientError,
} from "@repo/redbark";
import { z } from "zod";

import { SetupError } from "./errors.js";

const requiredScopes = [
    "account:read",
    "connections:read",
    "connections:write",
    "data:read",
    "categories:read",
    "events:read",
];
const accountEligibility = z.object({
    object: z.literal("account"),
    entitlements: z.object({ api_access: z.boolean() }),
    livemode: z.boolean(),
    key: z.object({ scopes: z.array(z.string().max(100)).max(100) }).nullable(),
});

/** Accept the wizard's unprefixed key once; the stored credential is always complete. */
export function normalizeRedbarkKey(value: string): string {
    const trimmed = value.trim();
    const key = trimmed.startsWith("rbk_live_")
        ? trimmed
        : `rbk_live_${trimmed}`;
    if (!/^rbk_live_[A-Za-z0-9]{64,256}$/.test(key))
        throw new SetupError("redbark_invalid");

    return key;
}

/** Verify the current SDK contract; extra scopes are allowed and billing dates are not guessed. */
export async function validateSetupRedbark(
    value: string,
    signal: AbortSignal,
    fetcher: typeof fetch = configuredFetch,
): Promise<string> {
    if (!value.trim()) throw new SetupError("redbark_required");
    const apiKey = normalizeRedbarkKey(value);
    try {
        const client = new RedbarkClient({
            apiKey,
            timeoutMs: 10_000,
            maxRetries: 0,
            maxResponseBytes: 128 * 1024,
            fetch: fetcher,
        });
        const parsed = accountEligibility.safeParse(
            await client.getMe({}, { signal }),
        );
        if (!parsed.success) throw new SetupError("unavailable", 503);
        const data = parsed.data;
        if (!data.entitlements.api_access || !data.livemode)
            throw new SetupError("redbark_plan");
        const scopes: readonly string[] = data.key?.scopes ?? [];
        if (!requiredScopes.every((scope) => scopes.includes(scope)))
            throw new SetupError("redbark_scopes");

        return apiKey;
    } catch (error) {
        if (error instanceof SetupError) throw error;
        if (
            error instanceof RedbarkApiError &&
            [401, 403].includes(error.status)
        )
            throw new SetupError("redbark_invalid");
        if (
            error instanceof RedbarkClientError &&
            error.code === "network" &&
            fetchTlsErrorCause(error.cause)
        )
            throw new SetupError("redbark_tls_failed", 503);

        throw new SetupError("unavailable", 503);
    }
}
