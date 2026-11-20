import "server-only";

import type * as Store from "@repo/database/wealth/property-valuations";
import type { PropertyValueResponse } from "@repo/shared/wealth/property-valuations";

import { ProError } from "../../services/pro/errors.js";
import { reportPropertyFailure } from "../../services/properties/logging.js";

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
const denied = new Set([
    "not_activated",
    "invalid_credentials",
    "invalid_license",
    "license_revoked",
]);
const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

/**
 * Schedule the next eligible check using the hosted delay and the previous durable cooldown.
 * A successful check or a different failure ends a property's sequence of rate limits.
 */
const propertyRetryDelay = (
    code: string,
    retryAfterMs: number,
    previousRateLimitMs: number,
): number => {
    if (code === "data_unavailable") return 7 * dayMs;
    if (denied.has(code)) return dayMs;

    // Double consecutive cooldowns up to one day, while respecting a longer hosted delay.
    const backoff =
        code === "rate_limited" ? Math.min(dayMs, previousRateLimitMs * 2) : 0;

    return Math.min(7 * dayMs, Math.max(hourMs, backoff, retryAfterMs));
};

/** Bounded sequential work with durable per-property leases and retry times. */
export const createPropertyRunner =
    (
        pro: PropertyClient,
        options: { store?: PropertyStore; now?: () => Date } = {},
    ) =>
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
        const store =
            options.store ??
            (await import("@repo/database/wealth/property-valuations"));
        const now = options.now ?? (() => new Date());
        let processed = 0,
            updated = 0,
            failed = 0,
            skipped = 0;
        // Claim one at a time so queued properties cannot expire before their request starts.
        for (let index = 0; index < 3; index++) {
            signal.throwIfAborted();
            let claim: Store.PropertyValuationClaim | undefined;
            try {
                [claim] = await store.claimPropertyValuations({
                    limit: 1,
                    now: now(),
                    leaseMs: 120000,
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
                                completedAt.getTime() + 6 * 3600000,
                            ),
                            retryScheduled: true,
                        },
                    );
                } else skipped++;
            } catch (error) {
                // Cancellation leaves a short, recoverable lease rather than writing through shutdown.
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
                // Only identify the upstream provider when the hosted response confirms the source of the limit.
                const storedCode =
                    code === "rate_limited" &&
                    error instanceof ProError &&
                    error.diagnostics?.property?.providerReason ===
                        "provider_rate_limited"
                        ? "provider_rate_limited"
                        : code;
                const failedAt = now();
                const details = {
                    status: denied.has(code)
                        ? 403
                        : code === "rate_limited"
                          ? 429
                          : 503,
                    signal,
                    propertyId: claim.id,
                    phase,
                    retryAt: new Date(failedAt.getTime() + retryAfterMs),
                };

                // Report both failures if retry persistence fails, preserving the original cause for the job runner.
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
                // Stop provider-wide failures; a missing estimate belongs to this property alone.
                if (code !== "data_unavailable") break;
            }
        }

        return { processed, updated, failed, skipped };
    };
