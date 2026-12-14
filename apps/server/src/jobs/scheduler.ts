import { randomUUID } from "node:crypto";
import { LEASE_SECONDS } from "@repo/database/jobs";
import { sanitizeJobResult } from "@repo/database/jobs/result";
import type {
    JobClaim,
    JobCompletion,
    JobStore,
} from "@repo/database/jobs/types";
import {
    type LogDetails,
    safeErrorDetails,
} from "@repo/observability/log-record";
import { waitUnlessAborted } from "../lib/abort.js";
import { reportCoreFailure } from "../logging.js";
import { captureCoreIssue, traceCoreOperation } from "../reporting.js";
import type { JobDefinition } from "./types.js";

const DEFAULT_POLL_MS = 1_000;
const MAX_POLL_MS = 60_000;
const DEFAULT_HEARTBEAT_MS = 10_000;
const MAX_HEARTBEAT_MS = LEASE_SECONDS * 500;
const DEFAULT_MAX_CONCURRENT = 4;
const CONCURRENCY_LIMIT = 32;
const MAX_JOB_TIMEOUT_MS = 86_400_000;
const PRUNE_INTERVAL_MS = 3_600_000;

interface RuntimeOptions {
    store: JobStore;
    definitions: readonly JobDefinition[];
    isReady(): boolean;
    pollMs?: number;
    heartbeatMs?: number;
    maxConcurrent?: number;
    report?(event: string, jobId?: string, details?: LogDetails): void;
}

interface PauseOptions {
    excludeRunId?: string;
    signal: AbortSignal;
}

interface JobRuntime {
    tick: () => Promise<void>;
    start: () => void;
    stop: () => void;
    pause: (options: PauseOptions) => Promise<() => void>;
    close: () => Promise<void>;
}

/**
 * Own durable claims, cancellation, lease fencing and scheduler shutdown.
 *
 * @param options - The durable store, registry and runtime readiness and timing limits.
 *
 * @returns A scheduler with explicit start, drain and maintenance controls.
 *
 * @throws {Error} If registry IDs are duplicated or runtime limits are invalid.
 *
 * @remarks Job timeouts request cancellation while the lease stays owned until work settles.
 */
export const createJobRuntime = ({
    store,
    definitions,
    isReady,
    pollMs = DEFAULT_POLL_MS,
    heartbeatMs = DEFAULT_HEARTBEAT_MS,
    maxConcurrent = DEFAULT_MAX_CONCURRENT,
    report = (event, jobId, details) =>
        reportCoreFailure("jobs.failed", event, undefined, {
            ...details,
            context: { jobId, ...details?.context },
        }),
}: RuntimeOptions): JobRuntime => {
    // Leave time for another renewal before the store can reassign a lease
    if (
        !Number.isSafeInteger(pollMs) ||
        pollMs < 1 ||
        pollMs > MAX_POLL_MS ||
        !Number.isSafeInteger(heartbeatMs) ||
        heartbeatMs < 1 ||
        heartbeatMs > MAX_HEARTBEAT_MS ||
        !Number.isSafeInteger(maxConcurrent) ||
        maxConcurrent < 1 ||
        maxConcurrent > CONCURRENCY_LIMIT
    )
        throw new Error("Invalid job runtime options");

    const registry = new Map(definitions.map((job) => [job.id, job]));
    if (
        registry.size !== definitions.length ||
        definitions.some(
            (job) =>
                !Number.isSafeInteger(job.timeoutMs) ||
                job.timeoutMs < 1 ||
                job.timeoutMs > MAX_JOB_TIMEOUT_MS,
        )
    )
        throw new Error("Invalid job definitions");

    const owner = randomUUID();
    const active = new Map<
        string,
        { runId: string; abort(): void; done: Promise<void> }
    >();
    const pauses = new Set<symbol>();
    let stopped = false;
    let started = false;
    let initialized = false;
    let lastPrune = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ticking: Promise<void> | undefined;
    let closing: Promise<void> | undefined;
    let pollStage = "initialize";

    /**
     * Run one claimed job while maintaining its group and store lease.
     *
     * @param claim - The durable run owned by this scheduler.
     */
    const launch = (claim: JobClaim): void => {
        const controller = new AbortController();
        let interruption: JobCompletion | undefined;
        let settled = false;
        let renewal: Promise<void> = Promise.resolve();
        let heartbeat: ReturnType<typeof setTimeout> | undefined;
        const context = {
            jobId: claim.jobId,
            runId: claim.id,
            group: claim.group,
        };

        /**
         * Preserve the first interruption while requesting cooperative cancellation.
         *
         * @param status - The outcome that supersedes the worker's final result.
         * @param errorCode - The optional durable reason for the interruption.
         */
        const interrupt = (
            status: JobCompletion["status"],
            errorCode?: JobCompletion["errorCode"],
        ): void => {
            interruption ??= {
                status,
                counts: {},
                ...(errorCode ? { errorCode } : {}),
            };
            controller.abort();
        };

        /** Renew ownership and observe persisted cancellation until the worker settles. */
        const renew = async (): Promise<void> => {
            try {
                const lease = await store.renew(claim);
                if (!lease.owned) interrupt("interrupted", "lease_lost");
                else if (lease.cancelRequested) interrupt("cancelled");
            } catch (error) {
                report("job_lease_unavailable", claim.jobId, {
                    ...safeErrorDetails(error),
                    context: {
                        ...context,
                        stage: "renew",
                        retryAfterMs: heartbeatMs,
                        action: "Work was interrupted because its lease could not be renewed.",
                    },
                });
                interrupt("interrupted", "lease_lost");
            } finally {
                // Keep renewing after an abort because provider work can still be running
                if (!settled) {
                    heartbeat = setTimeout(() => {
                        renewal = renew();
                    }, heartbeatMs);
                    heartbeat.unref();
                }
            }
        };

        // Start the deadline before passing the claim to the worker
        const job = registry.get(claim.jobId);
        const deadline = setTimeout(() => {
            report("job_deadline_exceeded", claim.jobId, {
                code: "deadline_exceeded",
                context: {
                    ...context,
                    timeoutMs: job?.timeoutMs,
                    action: "Cancellation was requested; ownership remains held until the work settles.",
                },
            });
            interrupt("timed_out", "deadline_exceeded");
        }, job?.timeoutMs ?? 1);
        deadline.unref();

        // Queue execution so the claim is registered before the worker can finish
        const done = Promise.resolve().then(async () => {
            let result: JobCompletion;
            try {
                if (!job || stopped || pauses.size > 0 || !isReady())
                    interrupt("interrupted", "runtime_stopped");
                renewal = renew();

                // Check for a persisted cancellation before starting side effects
                await renewal;
                if (interruption) result = interruption;
                else if (job)
                    result = sanitizeJobResult(
                        await traceCoreOperation("job.run", () =>
                            job.run({
                                signal: controller.signal,
                                runId: claim.id,
                            }),
                        ),
                    );
                else throw new Error("Job is unavailable");
            } catch (error) {
                result = {
                    status: "failed",
                    counts: {},
                    errorCode: "work_failed",
                };
                if (!controller.signal.aborted) {
                    captureCoreIssue(error);
                    report("job_failed", claim.jobId, {
                        ...safeErrorDetails(error),
                        context: { ...context, stage: "run" },
                    });
                }
            } finally {
                settled = true;
                clearTimeout(deadline);
                clearTimeout(heartbeat);
                await renewal;
            }

            // Complete only while the store still recognizes this lease
            try {
                if (!(await store.finish(claim, interruption ?? result)))
                    report("job_completion_fenced", claim.jobId, {
                        context: {
                            ...context,
                            stage: "finish",
                            action: "The lease no longer belongs to this run; its outcome was not overwritten.",
                        },
                    });
            } catch (error) {
                // Lease expiry will record interruption without repeating completed work
                report("job_completion_unavailable", claim.jobId, {
                    ...safeErrorDetails(error),
                    context: {
                        ...context,
                        stage: "finish",
                        action: "The expired lease will mark this run interrupted; completed work is not automatically repeated.",
                    },
                });
            } finally {
                active.delete(claim.group);
            }
        });

        active.set(claim.group, {
            runId: claim.id,
            abort: () => interrupt("interrupted", "runtime_stopped"),
            done,
        });
    };

    /** Initialize and prune the store before admitting bounded durable work. */
    const poll = async (): Promise<void> => {
        if (stopped || pauses.size > 0 || !isReady()) return;

        if (!initialized) {
            pollStage = "initialize";
            await store.initialize();
            initialized = true;
        }

        // Readiness or maintenance can change while the store initializes
        if (stopped || pauses.size > 0 || !isReady()) return;

        if (Date.now() - lastPrune >= PRUNE_INTERVAL_MS) {
            pollStage = "prune";
            await store.prune();
            lastPrune = Date.now();
        }

        // Dispatch due jobs before acquiring claims for groups with spare capacity
        pollStage = "dispatch";
        await store.dispatch();
        for (let i = 0; i < maxConcurrent && active.size < maxConcurrent; i++) {
            if (stopped || pauses.size > 0 || !isReady()) return;
            pollStage = "claim";
            const claim = await store.claim(owner, [...active.keys()]);
            if (!claim) return;
            launch(claim);
        }
    };

    /** Share any pending poll with startup, manual ticks and maintenance barriers. */
    const tick = (): Promise<void> => {
        ticking ??= poll()
            .catch((error: unknown) =>
                report("job_scheduler_unavailable", undefined, {
                    ...safeErrorDetails(error),
                    context: {
                        stage: pollStage,
                        retryAfterMs: pollMs,
                        action: "The scheduler will retry at the next poll.",
                    },
                }),
            )
            .finally(() => {
                ticking = undefined;
            });

        return ticking;
    };

    /** Schedule the next poll only after the preceding poll has settled. */
    const schedule = (): void => {
        if (stopped) return;

        timer = setTimeout(() => {
            void tick().finally(schedule);
        }, pollMs);
        timer.unref();
    };

    /** Stop admitting work and abort active claims without releasing them early. */
    const stop = (): void => {
        stopped = true;
        clearTimeout(timer);
        for (const work of active.values()) work.abort();
    };

    return {
        tick,
        start: (): void => {
            if (started || stopped) return;

            started = true;
            void tick().finally(schedule);
        },
        stop,

        /**
         * Pause claim admission and drain active runs before maintenance starts.
         *
         * @param options - Cancellation and the initiating run to leave active.
         *
         * @returns A function that releases this pause without clearing other pauses.
         */
        pause: async ({
            excludeRunId,
            signal,
        }: PauseOptions): Promise<() => void> => {
            signal.throwIfAborted();
            const token = Symbol("snapshot");
            pauses.add(token);
            const resume = (): void => {
                pauses.delete(token);
            };
            try {
                // Include any claim already in flight before taking the drain snapshot
                await waitUnlessAborted(ticking ?? Promise.resolve(), signal);
                await waitUnlessAborted(
                    Promise.all(
                        [...active.values()]
                            .filter((work) => work.runId !== excludeRunId)
                            .map((work) => work.done),
                    ),
                    signal,
                );

                return resume;
            } catch (error) {
                resume();
                throw error;
            }
        },

        /** Stop polling and share one drain promise across close callers. */
        close: (): Promise<void> => {
            closing ??= (async () => {
                stop();
                await ticking;
                await Promise.all(
                    [...active.values()].map((work) => work.done),
                );
            })();

            return closing;
        },
    };
};
