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
        if (!(await pro.getStatus()).features.includes("market_data"))
            return { skippedReason: "subscription_required" };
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
            const [claim] = await store.claimPropertyValuations({
                limit: 1,
                now: now(),
                leaseMs: 120000,
                signal,
            });
            if (!claim) break;
            processed++;
            try {
                const quote = await pro.propertyValue(claim.addressId, signal);
                signal.throwIfAborted();
                const result = await store.completePropertyValuation(
                    claim,
                    quote,
                    { now: now(), signal },
                );
                if (result === "updated") updated++;
                else if (result === "fx_unavailable") {
                    failed++;
                    reportPropertyFailure(
                        "monthly",
                        { code: "fx_unavailable" },
                        { status: 503, signal },
                    );
                } else skipped++;
            } catch (error) {
                // Cancellation leaves a short, recoverable lease rather than writing through shutdown.
                signal.throwIfAborted();
                const code =
                    error instanceof ProError
                        ? error.code
                        : "service_unavailable";
                failed++;
                reportPropertyFailure("monthly", error, {
                    status: denied.has(code)
                        ? 403
                        : code === "rate_limited"
                          ? 429
                          : 503,
                    signal,
                });
                const retryAfterMs =
                    code === "data_unavailable"
                        ? 7 * 86400000
                        : denied.has(code)
                          ? 86400000
                          : Math.max(
                                3600000,
                                error instanceof ProError
                                    ? error.retryAfterMs
                                    : 0,
                            );
                await store.failPropertyValuation(claim, code, {
                    now: now(),
                    retryAfterMs,
                    signal,
                });
                // Stop provider-wide failures; a missing estimate belongs to this property alone.
                if (code !== "data_unavailable") break;
            }
        }

        return { processed, updated, failed, skipped };
    };
