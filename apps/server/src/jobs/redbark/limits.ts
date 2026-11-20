import type { RedbarkApiError } from "@repo/redbark";

import type { Job } from "./model.ts";
import { operations } from "./operations.ts";
import type { Store } from "./store.ts";

type Tier = (typeof operations)[keyof typeof operations][2];
const tierOperations: Record<Tier, string[]> = {
    cheap: ["get_me"],
    mid: [],
    heavy: [],
};
for (const [operation, [, , tier]] of Object.entries(operations))
    tierOperations[tier].push(operation);

/**
 * Records the provider's retry deadline for the credential and operations sharing the exhausted limit.
 * Account-specific banking limits leave other accounts eligible. A throttled identity read
 * also blocks the cheap tier before a subsequent worker attempts to resolve the profile.
 */
export const deferRateLimit = async (
    store: Store,
    credential: string,
    error: RedbarkApiError,
    job?: Job,
): Promise<void> => {
    const code = error.error?.code?.slice(0, 100) || "rate_limit_exceeded";
    const tier = job
        ? operations[job.operation as keyof typeof operations][2]
        : "cheap";
    let affected = tierOperations[tier];
    let scope = "";

    // Authentication admission is shared by all reads. Banking admission can be limited to an account.
    if (code === "too_many_auth_attempts")
        affected = Object.values(tierOperations).flat();
    else if (
        job?.scope &&
        (code === "balance_refresh_limited" || code === "provider_wait")
    ) {
        scope = job.scope;
        affected =
            code === "balance_refresh_limited"
                ? [job.operation]
                : [...tierOperations.mid, ...tierOperations.heavy];
    }

    // Retry-After may be absent or zero. Use one minute as the fallback and avoid a zero-delay loop.
    const seconds = Math.ceil((error.metadata.retryAfterMs ?? 60_000) / 1000);
    await store.call("cooldown", {
        credential,
        operations: affected,
        scope,
        delay_seconds: Math.max(1, Math.min(2_147_483_647, seconds)),
        code,
        request_id: error.requestId?.slice(0, 100) ?? null,
    });
};
