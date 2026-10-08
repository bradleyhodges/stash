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
    maxJobs = 10,
) {
    const result = {
        processed: 0,
        identified: 0,
        negative: 0,
        logos: 0,
        deferred: 0,
        failed: 0,
        fallbackRequests: 0,
    };
    const deadline = Date.now() + 210_000;
    for (
        let i = 0;
        i < maxJobs && Date.now() < deadline && !signal.aborted;
        i++
    ) {
        const job = (await store.call("claim")) as Candidate | null;
        if (!job) break;
        const data = { id: job.id };
        try {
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
                    break;
                }
                const identity = await providers.identify(job, signal);
                if (identity) {
                    await store.call("identified", { ...data, identity });
                    result.identified++;
                } else if (job.country && !job.identity)
                    await store.call("fallback", data);
                else {
                    await store.call("negative", {
                        ...data,
                        code: "low_confidence",
                    });
                    result.negative++;
                }
            } else if (job.stage === "fallback") {
                if (
                    result.fallbackRequests >= 1 ||
                    !(await store.call("reserve", {
                        ...data,
                        provider: "brandfetch_transaction",
                    }))
                ) {
                    await store.call("defer", {
                        ...data,
                        code: "fallback_budget",
                    });
                    result.deferred++;
                } else {
                    result.fallbackRequests++;
                    const identity = await providers.fallback(job, signal);
                    if (identity) {
                        await store.call("identified", { ...data, identity });
                        result.identified++;
                    } else {
                        await store.call("negative", {
                            ...data,
                            code: "low_confidence",
                        });
                        result.negative++;
                    }
                }
            } else if (job.identity) {
                const logo = await providers.logo(job.identity, signal);
                await store.call(logo ? "logo" : "complete", {
                    ...data,
                    ...logo,
                });
                if (logo) result.logos++;
            } else throw new EnrichmentError("missing_identity");
            result.processed++;
        } catch (error) {
            if (
                error instanceof EnrichmentError &&
                error.code === "database_operation_failed"
            )
                throw error;
            // Never report descriptors, API bodies, headers, or raw transport error messages.
            const code =
                error instanceof EnrichmentError
                    ? error.code
                    : "enrichment_failed";
            await store.call("retry", { ...data, code });
            result.failed++;
            if (
                signal.aborted ||
                (error instanceof EnrichmentError && error.stop)
            )
                break;
        }
    }
    return result;
}
