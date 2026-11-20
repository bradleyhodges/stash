import type { MerchantCooldown } from "@repo/database/merchants/cooldowns";

import type { JobFailureReporter } from "../reporting.js";
import {
    type Candidate,
    type createProviders,
    EnrichmentError,
} from "./providers.ts";

export interface Store {
    call(action: string, data?: Record<string, unknown>): Promise<unknown>;
}

/** Durable stage checkpoints prevent logo failures from repeating identification. */
export async function enrich(
    store: Store,
    providers: ReturnType<typeof createProviders>,
    signal: AbortSignal,
    maxJobs = 60,
    concurrency = 1,
    reportFailure?: JobFailureReporter,
) {
    signal.throwIfAborted();
    const rules = (await store.call("match_rules", { limit: 200 })) as {
        processed: number;
        matched: number;
        ambiguous: number;
        remaining: boolean;
        version?: string;
    };
    const result = {
        rulesProcessed: rules.processed,
        rulesMatched: rules.matched,
        rulesAmbiguous: rules.ambiguous,
        rulesRemaining: rules.remaining,
        catalogueVersion: rules.version,
        processed: 0,
        // The existing processed count also includes deferred fallback candidates.
        succeeded: 0,
        identified: 0,
        negative: 0,
        logos: 0,
        logoBlocked: 0,
        deferred: 0,
        failed: 0,
        fallbackRequests: 0,
        stopReason: null as string | null,
    };
    let claimed = 0;
    let stopped = false;
    let fallbackSlots = 0;
    const deadline = Date.now() + 210_000;
    async function drain() {
        while (
            claimed < maxJobs &&
            !stopped &&
            Date.now() < deadline &&
            !signal.aborted
        ) {
            claimed++;
            const job = (await store.call("claim")) as Candidate | null;
            if (!job) break;
            const data = { id: job.id };
            try {
                const missingProvider =
                    job.stage === "identify" && providers.canIdentify === false
                        ? "openai_not_configured"
                        : job.stage === "fallback" &&
                            providers.canFallback === false
                          ? "brandfetch_not_configured"
                          : job.stage === "logo" && providers.canLogo === false
                            ? "brandfetch_logo_not_configured"
                            : null;
                if (missingProvider) {
                    await store.call("defer", {
                        ...data,
                        code: missingProvider,
                    });
                    result.deferred++;
                    continue;
                }
                if (job.stage === "identify") {
                    if (
                        !(await store.call("reserve", {
                            ...data,
                            provider: "openai",
                        }))
                    ) {
                        await store.call("defer", {
                            ...data,
                            code: "openai_daily_limit",
                        });
                        result.deferred++;
                        result.stopReason = "openai_daily_limit";
                        stopped = true;
                        break;
                    }
                    const identity = await providers.identify(job, signal);
                    if (identity) {
                        await store.call("identified", { ...data, identity });
                        result.identified++;
                    } else if (!job.researchAttempt && !job.identity)
                        await store.call("research", data);
                    else if (job.country && !job.identity)
                        await store.call("fallback", data);
                    else {
                        await store.call("negative", {
                            ...data,
                            code: "low_confidence",
                        });
                        result.negative++;
                    }
                    result.succeeded++;
                } else if (job.stage === "fallback") {
                    const fallbackSlot = fallbackSlots++ < 3;
                    if (
                        !fallbackSlot ||
                        !(await store.call("reserve", {
                            ...data,
                            provider: "brandfetch_transaction",
                        }))
                    ) {
                        await store.call("defer", {
                            ...data,
                            code: fallbackSlot
                                ? "fallback_budget"
                                : "fallback_run_limit",
                        });
                        result.deferred++;
                    } else {
                        result.fallbackRequests++;
                        const identity = await providers.fallback(job, signal);
                        if (identity) {
                            await store.call("identified", {
                                ...data,
                                identity,
                            });
                            result.identified++;
                        } else {
                            await store.call("negative", {
                                ...data,
                                code: "low_confidence",
                            });
                            result.negative++;
                        }
                        result.succeeded++;
                    }
                } else if (job.identity) {
                    const logo = await providers.logo(job.identity, signal);
                    await store.call(logo ? "logo" : "complete", {
                        ...data,
                        ...logo,
                        logo_url:
                            providers.logoReference?.(job.identity) ?? null,
                        code:
                            providers.logoCaching === false
                                ? "logo_cache_not_authorized"
                                : logo
                                  ? null
                                  : "logo_not_found",
                    });
                    if (logo) result.logos++;
                    if (providers.logoCaching === false) result.logoBlocked++;
                    result.succeeded++;
                } else throw new EnrichmentError("missing_identity");
                result.processed++;
            } catch (error) {
                const context = {
                    merchantId: job.id,
                    stage: job.stage,
                    attempt: job.attempts + 1,
                };
                if (
                    error instanceof EnrichmentError &&
                    error.code.startsWith("database_")
                ) {
                    stopped = true;
                    if (!signal.aborted)
                        reportFailure?.(error, {
                            ...context,
                            action: "stop",
                            reason: "database_result_uncertain",
                        });
                    throw error;
                }
                // Durable workflow codes stay fixed; detailed diagnostics use a separate administrator boundary.
                const code =
                    error instanceof EnrichmentError
                        ? error.code
                        : "enrichment_failed";
                const shouldStop =
                    signal.aborted ||
                    (error instanceof EnrichmentError && error.stop);
                if (shouldStop) {
                    stopped = true;
                    result.stopReason = code;
                }
                const deferred =
                    code === "provider_insufficient_quota" ||
                    code === "merchant_rules_pending" ||
                    code.endsWith("_not_configured");
                if (!signal.aborted)
                    reportFailure?.(error, {
                        ...context,
                        code,
                        action: deferred ? "defer" : "retry",
                        stopped: shouldStop,
                    });
                await store.call(deferred ? "defer" : "retry", {
                    ...data,
                    code,
                });
                if (deferred) result.deferred++;
                else result.failed++;
                if (shouldStop) break;
            }
        }
    }
    const settled = await Promise.allSettled(
        Array.from(
            { length: Math.max(1, Math.min(12, Math.floor(concurrency))) },
            drain,
        ),
    );
    const failed = settled.find((item) => item.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
    const cooldowns = (await store.call("cooldowns")) as MerchantCooldown[];
    if (cooldowns.length) result.stopReason ??= "provider_insufficient_quota";

    return {
        ...result,
        cooldowns,
        status: result.failed
            ? "failed"
            : result.deferred || cooldowns.length
              ? "deferred"
              : "completed",
    };
}
