import "server-only";

import type * as Store from "@repo/database/wealth/property-valuations";
import type { PropertyValueResponse } from "@repo/shared/wealth/property-valuations";
import { ProError } from "../../services/pro/errors.js";
import { reportPropertyFailure } from "../../services/properties/logging.js";

const MAX_PROPERTIES_PER_RUN = 3;
const PROPERTY_LEASE_MS = 120_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const FX_RETRY_MS = 6 * HOUR_MS;
const MAX_RETRY_MS = 7 * DAY_MS;

const PROVIDER_DENIAL_CODES = new Set([
    "not_activated",
    "invalid_credentials",
    "invalid_license",
    "license_revoked",
]);

interface PropertyClient {
    getStatus(): Promise<{ features: readonly string[] }>;
    propertyValue(
        addressId: string,
        signal?: AbortSignal,
    ): Promise<PropertyValueResponse>;
}
type PropertyStore = Pick<
    typeof Store,
    | "claimPropertyValuations"
    | "completePropertyValuation"
    | "failPropertyValuation"
>;
type PropertyRunner = (context: {
    signal: AbortSignal;
}) => Promise<Record<string, unknown>>;

/**
 * Bound the next eligible check using the hosted delay and the previous cooldown.
 *
 * @param code - The current valuation failure code.
 * @param retryAfterMs - The delay requested by the host.
 * @param previousRateLimitMs - The previous consecutive rate-limit delay from the store.
 *
 * @returns The retry delay for this property.
 */
const propertyRetryDelay = (
    code: string,
    retryAfterMs: number,
    previousRateLimitMs: number,
): number => {
    if (code === "data_unavailable") return MAX_RETRY_MS;
    if (PROVIDER_DENIAL_CODES.has(code)) return DAY_MS;

    // Double consecutive cooldowns up to one day while respecting a longer hosted delay
    const backoff =
        code === "rate_limited" ? Math.min(DAY_MS, previousRateLimitMs * 2) : 0;

    return Math.min(MAX_RETRY_MS, Math.max(HOUR_MS, backoff, retryAfterMs));
};

/**
 * Create a bounded runner for due Pro property valuations.
 *
 * @param pro - The core client for entitlement checks and estimates.
 * @param options - Optional durable store or clock overrides for fixtures.
 *
 * @returns A runner that processes due properties under separate durable leases.
 */
export const createPropertyRunner =
    (
        pro: PropertyClient,
        options: { store?: PropertyStore; now?: () => Date } = {},
    ): PropertyRunner =>
    async ({
        signal,
    }: {
        signal: AbortSignal;
    }): Promise<Record<string, unknown>> => {
        signal.throwIfAborted();
        try {
            if (!(await pro.getStatus()).features.includes("market_data"))
                return { skippedReason: "subscription_required" };
        } catch (error) {
            reportPropertyFailure("monthly", error, {
                status: 503,
                signal,
                phase: "entitlement",
            });
            throw error;
        }

        // Open the durable store only after confirming the instance is entitled
        const store =
            options.store ??
            (await import("@repo/database/wealth/property-valuations"));
        const now = options.now ?? (() => new Date());
        let processed = 0;
        let updated = 0;
        let failed = 0;
        let skipped = 0;

        // Claim one at a time so a lease cannot expire while waiting behind another request
        for (let index = 0; index < MAX_PROPERTIES_PER_RUN; index++) {
            signal.throwIfAborted();
            let claim: Store.PropertyValuationClaim | undefined;
            try {
                [claim] = await store.claimPropertyValuations({
                    limit: 1,
                    now: now(),
                    leaseMs: PROPERTY_LEASE_MS,
                    signal,
                });
            } catch (error) {
                reportPropertyFailure("monthly", error, {
                    status: 503,
                    signal,
                    phase: "claim",
                });
                throw error;
            }

            if (!claim) break;
            processed++;
            let phase: "fetch" | "complete" = "fetch";
            try {
                const quote = await pro.propertyValue(claim.addressId, signal);
                signal.throwIfAborted();
                phase = "complete";
                const completedAt = now();
                const result = await store.completePropertyValuation(
                    claim,
                    quote,
                    { now: completedAt, signal },
                );
                if (result === "updated") updated++;
                else if (result === "fx_unavailable") {
                    failed++;
                    reportPropertyFailure(
                        "monthly",
                        { code: "fx_unavailable" },
                        {
                            status: 503,
                            signal,
                            propertyId: claim.id,
                            retryAt: new Date(
                                completedAt.getTime() + FX_RETRY_MS,
                            ),
                            retryScheduled: true,
                        },
                    );
                } else skipped++;
            } catch (error) {
                // Let the durable lease recover after cancellation instead of writing through shutdown
                signal.throwIfAborted();
                if (error instanceof ProError && error.code === "cancelled")
                    throw error;
                const code =
                    error instanceof ProError
                        ? error.code
                        : "service_unavailable";
                failed++;
                const retryAfterMs = propertyRetryDelay(
                    code,
                    error instanceof ProError ? error.retryAfterMs : 0,
                    claim.previousRateLimitMs,
                );

                // Attribute a rate limit to the upstream provider only when the host confirms it
                const storedCode =
                    code === "rate_limited" &&
                    error instanceof ProError &&
                    error.diagnostics?.property?.providerReason ===
                        "provider_rate_limited"
                        ? "provider_rate_limited"
                        : code;
                const failedAt = now();
                const details = {
                    status: PROVIDER_DENIAL_CODES.has(code)
                        ? 403
                        : code === "rate_limited"
                          ? 429
                          : 503,
                    signal,
                    propertyId: claim.id,
                    phase,
                    retryAt: new Date(failedAt.getTime() + retryAfterMs),
                };

                // Report both failures if storing the retry also fails
                let saved: Awaited<
                    ReturnType<PropertyStore["failPropertyValuation"]>
                >;
                try {
                    saved = await store.failPropertyValuation(
                        claim,
                        storedCode,
                        {
                            now: failedAt,
                            retryAfterMs,
                            signal,
                        },
                    );
                } catch (storageError) {
                    signal.throwIfAborted();
                    reportPropertyFailure("monthly", error, {
                        ...details,
                        retryScheduled: false,
                    });
                    reportPropertyFailure("monthly", storageError, {
                        ...details,
                        status: 503,
                        phase: "retry",
                        retryScheduled: false,
                    });
                    throw new AggregateError(
                        [error, storageError],
                        "The property valuation failed and its retry could not be recorded",
                        { cause: error },
                    );
                }
                reportPropertyFailure("monthly", error, {
                    ...details,
                    retryAt: saved.retryAt ?? undefined,
                    retryScheduled: saved.propertyRetryScheduled,
                    superseded: !saved.propertyRetryScheduled,
                });

                // Stop after provider-wide failures while letting isolated missing estimates continue
                if (code !== "data_unavailable") break;
            }
        }

        return { processed, updated, failed, skipped };
    };
