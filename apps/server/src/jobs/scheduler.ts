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
import type { JobDefinition } from "./types.js";

interface Options {
    store: JobStore;
    definitions: readonly JobDefinition[];
    isReady(): boolean;
    pollMs?: number;
    heartbeatMs?: number;
    maxConcurrent?: number;
    report?(event: string, jobId?: string, details?: LogDetails): void;
}
/** Own claims, cancellation, fencing and drain. A timeout never releases unsettled work. */
export function createJobRuntime({
    store,
    definitions,
    isReady,
    pollMs = 1000,
    heartbeatMs = 10_000,
    maxConcurrent = 4,
    report = (event, jobId, details) =>
        reportCoreFailure("jobs.failed", event, undefined, {
            ...details,
            context: { jobId, ...details?.context },
        }),
}: Options) {
    // Leave time for at least one more renewal before the store can reassign a lease.
    if (
        !Number.isSafeInteger(pollMs) ||
        pollMs < 1 ||
        pollMs > 60_000 ||
        !Number.isSafeInteger(heartbeatMs) ||
        heartbeatMs < 1 ||
        heartbeatMs > LEASE_SECONDS * 500 ||
        !Number.isSafeInteger(maxConcurrent) ||
        maxConcurrent < 1 ||
        maxConcurrent > 32
    )
        throw new Error("Invalid job runtime options");

    const registry = new Map(definitions.map((job) => [job.id, job]));
    if (
        registry.size !== definitions.length ||
        definitions.some(
            (job) =>
                !Number.isSafeInteger(job.timeoutMs) ||
                job.timeoutMs < 1 ||
                job.timeoutMs > 86_400_000,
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

    function launch(claim: JobClaim) {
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
        const interrupt = (
            status: JobCompletion["status"],
            errorCode?: JobCompletion["errorCode"],
        ) => {
            interruption ??= {
                status,
                counts: {},
                ...(errorCode ? { errorCode } : {}),
            };
            controller.abort();
        };
        const renew = async () => {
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
                // Keep renewing cancelled/timed-out work until it really settles. An
                // abort signal alone is not evidence that provider work has stopped.
                if (!settled) {
                    heartbeat = setTimeout(() => {
                        renewal = renew();
                    }, heartbeatMs);
                    heartbeat.unref();
                }
            }
        };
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
        const done = Promise.resolve().then(async () => {
            let result: JobCompletion;
            try {
                if (!job || stopped || pauses.size > 0 || !isReady())
                    interrupt("interrupted", "runtime_stopped");
                renewal = renew();
                // Check an immediately cancelled command before starting side effects.
                await renewal;
                if (interruption) result = interruption;
                else if (job)
                    result = sanitizeJobResult(
                        await job.run({
                            signal: controller.signal,
                            runId: claim.id,
                        }),
                    );
                else throw new Error("Job is unavailable");
            } catch (error) {
                result = {
                    status: "failed",
                    counts: {},
                    errorCode: "work_failed",
                };
                if (!controller.signal.aborted)
                    report("job_failed", claim.jobId, {
                        ...safeErrorDetails(error),
                        context: { ...context, stage: "run" },
                    });
            } finally {
                settled = true;
                clearTimeout(deadline);
                clearTimeout(heartbeat);
                await renewal;
            }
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
                // The expired lease will mark this run interrupted. Never rerun it.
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
    }

    async function poll() {
        if (stopped || pauses.size > 0 || !isReady()) return;
        if (!initialized) {
            pollStage = "initialize";
            await store.initialize();
            initialized = true;
        }
        if (stopped || pauses.size > 0 || !isReady()) return;
        if (Date.now() - lastPrune >= 3_600_000) {
            pollStage = "prune";
            await store.prune();
            lastPrune = Date.now();
        }
        pollStage = "dispatch";
        await store.dispatch();
        for (let i = 0; i < maxConcurrent && active.size < maxConcurrent; i++) {
            if (stopped || pauses.size > 0 || !isReady()) return;
            pollStage = "claim";
            const claim = await store.claim(owner, [...active.keys()]);
            if (!claim) return;
            launch(claim);
        }
    }
    function tick() {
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
    }
    function schedule() {
        if (stopped) return;
        timer = setTimeout(() => {
            void tick().finally(schedule);
        }, pollMs);
        timer.unref();
    }
    function stop() {
        stopped = true;
        clearTimeout(timer);
        for (const work of active.values()) work.abort();
    }

    return {
        tick,
        start() {
            if (started || stopped) return;
            started = true;
            void tick().finally(schedule);
        },
        stop,
        async pause({
            excludeRunId,
            signal,
        }: {
            excludeRunId?: string;
            signal: AbortSignal;
        }) {
            signal.throwIfAborted();
            const token = Symbol("snapshot");
            pauses.add(token);
            const resume = () => {
                pauses.delete(token);
            };
            try {
                // Include any claim already in flight, then wait for its fenced completion.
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
        close() {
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
}
