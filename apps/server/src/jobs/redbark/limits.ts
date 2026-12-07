import type { RedbarkApiError } from "@repo/redbark";
import type { Job } from "./model.ts";
import { operations } from "./operations.ts";
import type { Store } from "./store.ts";

const FALLBACK_RETRY_MS = 60_000;
const MAX_DELAY_SECONDS = 2_147_483_647;
const MAX_DIAGNOSTIC_FIELD_LENGTH = 100;

type Tier = (typeof operations)[keyof typeof operations][2];

const TIER_OPERATIONS: Record<Tier, string[]> = {
    cheap: ["get_me"],
    mid: [],
    heavy: [],
};

for (const [operation, [, , tier]] of Object.entries(operations))
    TIER_OPERATIONS[tier].push(operation);

/**
 * Record Redbark's retry deadline for reads that share the exhausted limit.
 *
 * @param store - The queue store that persists the cooldown.
 * @param credential - The durable credential identity.
 * @param error - The provider's throttling response and retry metadata.
 * @param job - The affected job, when the throttle came from an account request.
 *
 * @remarks A throttled identity read delays the cheap tier even before the next
 * worker resolves the profile. Account-specific banking limits leave other accounts eligible.
 */
export const deferRateLimit = async (
    store: Store,
    credential: string,
    error: RedbarkApiError,
    job?: Job,
): Promise<void> => {
    const code =
        error.error?.code?.slice(0, MAX_DIAGNOSTIC_FIELD_LENGTH) ||
        "rate_limit_exceeded";
    const tier = job
        ? operations[job.operation as keyof typeof operations][2]
        : "cheap";
    let affected = TIER_OPERATIONS[tier];
    let scope = "";

    // Extend authentication limits to all reads or narrow banking limits to the affected account
    if (code === "too_many_auth_attempts")
        affected = Object.values(TIER_OPERATIONS).flat();
    else if (
        job?.scope &&
        (code === "balance_refresh_limited" || code === "provider_wait")
    ) {
        scope = job.scope;
        affected =
            code === "balance_refresh_limited"
                ? [job.operation]
                : [...TIER_OPERATIONS.mid, ...TIER_OPERATIONS.heavy];
    }

    // Use a default when Retry-After is absent and avoid a zero-delay loop
    const seconds = Math.ceil(
        (error.metadata.retryAfterMs ?? FALLBACK_RETRY_MS) / 1_000,
    );
    await store.call("cooldown", {
        credential,
        operations: affected,
        scope,
        delay_seconds: Math.max(1, Math.min(MAX_DELAY_SECONDS, seconds)),
        code,
        request_id:
            error.requestId?.slice(0, MAX_DIAGNOSTIC_FIELD_LENGTH) ?? null,
    });
};
