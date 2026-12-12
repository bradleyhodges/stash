import type { MerchantCooldown } from "@repo/database/merchants/cooldowns";
import type { JobFailureReporter } from "../reporting.js";
import {
    type Candidate,
    type createProviders,
    EnrichmentError,
} from "./providers.ts";

const RULES_PER_BATCH = 200;
const MAX_RULE_BATCHES = 4;
const RULE_WORK_BUDGET_MS = 20_000;
const DEFAULT_MAX_JOBS = 60;
const MAX_CONCURRENCY = 12;
const MAX_FALLBACK_REQUESTS = 3;
const WORK_BUDGET_MS = 210_000;

export interface Store {
    call(action: string, data?: Record<string, unknown>): Promise<unknown>;
}

type EnrichmentCounters = {
    rulesProcessed: number;
    rulesMatched: number;
    rulesAmbiguous: number;
    rulesRemaining: boolean;
    catalogueVersion: string | undefined;
    processed: number;
    succeeded: number;
    identified: number;
    negative: number;
    logos: number;
    logoBlocked: number;
    deferred: number;
    failed: number;
    fallbackRequests: number;
    stopReason: string | null;
};

type EnrichmentOutcome = EnrichmentCounters & {
    cooldowns: MerchantCooldown[];
    status: string;
};

/**
 * Match catalogue rules and process independently checkpointed enrichment stages.
 *
 * @param store - The store used to claim, reserve and checkpoint each stage.
 * @param providers - The configured research, fallback and artwork providers.
 * @param signal - Cancels new claims and ongoing provider work.
 * @param maxJobs - The largest number of stages to attempt this invocation.
 * @param concurrency - The number of claim loops to run concurrently, within the worker limit.
 * @param reportFailure - Optional administrator-facing diagnostic reporter.
 *
 * @returns Counts and durable provider cooldowns for the invocation.
 */
export const enrich = async (
    store: Store,
    providers: ReturnType<typeof createProviders>,
    signal: AbortSignal,
    maxJobs: number = DEFAULT_MAX_JOBS,
    concurrency: number = 1,
    reportFailure?: JobFailureReporter,
): Promise<EnrichmentOutcome> => {
    signal.throwIfAborted();

    // Evaluate local catalogue matches before admitting any paid work
    const rules = await drainCatalogueBacklog(store, signal);

    const result: EnrichmentCounters = {
        rulesProcessed: rules.processed,
        rulesMatched: rules.matched,
        rulesAmbiguous: rules.ambiguous,
        rulesRemaining: rules.remaining,
        catalogueVersion: rules.version,
        processed: 0,
        // The processed count also includes deferred fallback candidates
        succeeded: 0,
        identified: 0,
        negative: 0,
        logos: 0,
        logoBlocked: 0,
        deferred: 0,
        failed: 0,
        fallbackRequests: 0,
        stopReason: null,
    };

    let claimed = 0;
    let stopped = false;
    let fallbackSlots = 0;
    const deadline = Date.now() + WORK_BUDGET_MS;

    /** Claim and checkpoint stages until the shared budget or cancellation stops this loop. */
    const drain = async (): Promise<void> => {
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
                // Defer disabled providers before reserving a billable request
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
                    // Reserve quota before dispatch, including attempts with uncertain outcomes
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
                    const fallbackSlot =
                        fallbackSlots++ < MAX_FALLBACK_REQUESTS;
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
                    // Save artwork separately so a logo failure cannot replay research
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

                // Persist fixed workflow codes and report the underlying diagnostic separately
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
    };

    // Let all claim loops settle so the scheduler can safely release the run
    const settled = await Promise.allSettled(
        Array.from(
            {
                length: Math.max(
                    1,
                    Math.min(MAX_CONCURRENCY, Math.floor(concurrency)),
                ),
            },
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
};

type RuleBatch = {
    processed: number;
    matched: number;
    ambiguous: number;
    remaining: boolean;
    version?: string;
};

/** Catches up a stale catalogue in short transactions while reserving time for enrichment. */
const drainCatalogueBacklog = async (
    store: Store,
    signal: AbortSignal,
): Promise<RuleBatch> => {
    const summary: RuleBatch = {
        processed: 0,
        matched: 0,
        ambiguous: 0,
        remaining: false,
    };
    const until = Date.now() + RULE_WORK_BUDGET_MS;

    for (
        let index = 0;
        index < MAX_RULE_BATCHES && Date.now() < until;
        index += 1
    ) {
        signal.throwIfAborted();
        const batch = (await store.call("match_rules", {
            limit: RULES_PER_BATCH,
        })) as RuleBatch;

        // Yield when competing writers hold rows or the current catalogue is up to date
        summary.processed += batch.processed;
        summary.matched += batch.matched;
        summary.ambiguous += batch.ambiguous;
        summary.remaining = batch.remaining;
        summary.version = batch.version;
        if (!batch.remaining || batch.processed < RULES_PER_BATCH) break;
    }

    return summary;
};
