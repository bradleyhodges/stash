import { setTimeout as sleep } from "node:timers/promises";
import { REDBARK_CONSUMER_LEASE_SECONDS } from "@repo/database/redbark/commands";
import {
    RedbarkApiError,
    type RedbarkClient,
    RedbarkClientError,
} from "@repo/redbark";
import type { Account } from "@repo/redbark/types";
import type { JobFailureReporter } from "../reporting.js";
import { deferRateLimit } from "./limits.ts";
import { ConsumerError, object, sanitize, type Task, text } from "./model.ts";
import { operations } from "./operations.ts";
import { pageCommit, requestInput } from "./page.ts";
import { hasScope, roots } from "./planner.ts";
import type { Store } from "./store.ts";

const CHEAP_REQUEST_INTERVAL_MS = 1_100;
const OTHER_REQUEST_INTERVAL_MS = 2_100;
const MAX_BATCH_RECORDS = 500;
const MAX_RETRY_ATTEMPTS = 4;
const RETRY_BASE_DELAY_MS = 60_000;
const RETRYABLE_STATUSES = [500, 502, 503, 504, 424];
const RETRYABLE_TRANSPORT_ERRORS = ["network", "timeout"];

export interface WorkerOptions {
    client: RedbarkClient;
    credentialId: string;
    /** Locate older persisted gates for the same provider key during the leased profile check. */
    legacyCredentialId: string;
    store: Store;
    baseUrl: string;
    enqueue: boolean;
    signal: AbortSignal;
    /** Stops further provider reads while allowing durable writes to settle. */
    budget?: AbortSignal;
    /** Allow deterministic scheduling tests. */
    pause?: (ms: number, signal: AbortSignal) => Promise<void>;
    now?: () => number;
    reportFailure?: JobFailureReporter;
}

type PageOutcome = {
    pages: number;
    failures: number;
    status?: string;
    deferred?: number;
};

type WorkerOutcome =
    | PageOutcome
    | {
          status: string;
          pages?: undefined;
          failures?: undefined;
          deferred?: undefined;
      };

/**
 * Process sequential Redbark pages under a renewable database fence.
 *
 * @param options - The leased store, credential identity, cancellable client and pacing controls.
 *
 * @returns The durable run outcome and aggregate page counters.
 *
 * @throws {Error} If credentials are rejected or database ownership becomes uncertain.
 *
 * @remarks Completed checkpoints survive interrupted runs and deployment restarts.
 */
export const consume = async (
    options: WorkerOptions,
): Promise<WorkerOutcome> => {
    const { store, client, credentialId: credential } = options;
    options.signal.throwIfAborted();
    const acquired = await store.call("acquire");
    if (!acquired.acquired) return { status: "busy" };

    // Combine caller cancellation and lease loss before requesting any provider data
    const lease = new AbortController();
    const signal = AbortSignal.any([options.signal, lease.signal]);
    const reads = options.budget
        ? AbortSignal.any([signal, options.budget])
        : signal;
    let heartbeat: ReturnType<typeof setTimeout> | undefined;
    let renewal: Promise<void> | undefined;
    let finishing = false;

    /** Keep the database fence valid while the worker waits on network requests or rate gates. */
    const scheduleRenewal = (): void => {
        if (finishing || signal.aborted) return;

        heartbeat = setTimeout(
            () => {
                renewal = store.call("renew").then(
                    ({ owned }) => {
                        if (owned !== true)
                            lease.abort(
                                new ConsumerError("lease_or_revision_lost"),
                            );
                        scheduleRenewal();
                    },
                    (error: unknown) => lease.abort(error),
                );
            },
            (REDBARK_CONSUMER_LEASE_SECONDS * 1000) / 3,
        );
        heartbeat.unref();
    };

    scheduleRenewal();

    const now = options.now ?? Date.now;
    const pause =
        options.pause ??
        (async (ms: number, signal: AbortSignal): Promise<void> => {
            await sleep(ms, undefined, { signal });
        });
    const nextAllowed: Record<string, number> = {};
    let pages = 0;
    let failures = 0;

    /** Page and checkpoint while this invocation owns the renewable database fence. */
    const consumePages = async (): Promise<PageOutcome> => {
        // Charge the profile read to the cheap tier and honour persisted cooldowns
        const gate = await store.call("profile", {
            credential,
            legacy_credential: options.legacyCredentialId,
            enqueue: options.enqueue,
        });
        signal.throwIfAborted();
        if (gate.deferred || reads.aborted)
            return { status: "deferred", pages, failures, deferred: 1 };
        nextAllowed.cheap = now() + CHEAP_REQUEST_INTERVAL_MS;

        let profile: Account;
        try {
            profile = await client.getMe({}, { signal: reads });
        } catch (error) {
            signal.throwIfAborted();
            if (options.budget?.aborted && !(error instanceof RedbarkApiError))
                return { status: "deferred", pages, failures, deferred: 1 };
            if (!(error instanceof RedbarkApiError) || error.status !== 429)
                throw error;
            await deferRateLimit(store, credential, error);

            return { status: "deferred", pages, failures, deferred: 1 };
        }
        signal.throwIfAborted();
        if (!profile.id || profile.object !== "account")
            throw new ConsumerError("invalid_account_profile");

        // Start discovery only when the durable profile gate permits it
        if (gate.enqueue)
            await store.call("enqueue", {
                credential,
                profile: sanitize(profile),
                jobs: roots(),
            });

        while (!reads.aborted) {
            const next = await store.call("next", {
                account: profile.id,
                credential,
            });
            if (reads.aborted) break;
            if (!next.task) {
                const finish = await store.call("finish", {
                    account: profile.id,
                });

                return { ...finish, pages, failures };
            }

            const task = object(next.task) as unknown as Task;
            const startedAt = text(next.started_at);
            const common = {
                account: profile.id,
                task_id: task.id,
                revision: task.revision,
            };
            let stage = "prepare";
            try {
                // Restrict reads to known operations and skip unavailable scopes
                if (!Object.hasOwn(operations, task.spec.operation))
                    throw new ConsumerError("unsupported_operation");
                const [path, scope, tier] =
                    operations[task.spec.operation as keyof typeof operations];
                if (!hasScope(profile, scope)) {
                    await store.call("fail", {
                        ...common,
                        skip: true,
                        retry: false,
                        delay_seconds: 1,
                        code: "scope_unavailable",
                    });
                    continue;
                }

                // Pace requests below the per-key tier ceilings
                stage = "pace";
                const delay = Math.max(0, (nextAllowed[tier] ?? 0) - now());
                if (delay) await pause(delay, reads);
                if (reads.aborted) break;
                nextAllowed[tier] =
                    now() +
                    (tier === "cheap"
                        ? CHEAP_REQUEST_INTERVAL_MS
                        : OTHER_REQUEST_INTERVAL_MS);

                // Derive the only valid continuation path from the trusted operation and its input
                stage = "prepare";
                const input = requestInput(task);
                const expectedPath = path.replace(
                    /\{([^}]+)\}/g,
                    (_match, key: string) =>
                        encodeURIComponent(
                            text(
                                (input as { path?: Record<string, unknown> })
                                    .path?.[key],
                            ),
                        ),
                );
                const expectedUrl = new URL(
                    `${options.baseUrl.replace(/\/$/, "")}${expectedPath}`,
                );
                stage = "request";
                const response = await client.requestWithResponse(
                    task.spec.operation,
                    input,
                    { signal: reads },
                );

                signal.throwIfAborted();
                stage = "transform";
                const commit = pageCommit(
                    task,
                    response.data,
                    response.metadata,
                    expectedUrl,
                    startedAt,
                );

                // Bound each write and advance the page cursor only with the final batch
                const batches = Math.max(
                    1,
                    Math.ceil(
                        Math.max(
                            commit.records.length,
                            commit.children.length,
                        ) / MAX_BATCH_RECORDS,
                    ),
                );
                for (let batch = 0; batch < batches; batch++) {
                    stage = "commit";
                    signal.throwIfAborted();
                    const last = batch === batches - 1;
                    await store.call("commit", {
                        ...common,
                        revision: task.revision + batch,
                        records: commit.records.slice(
                            batch * MAX_BATCH_RECORDS,
                            (batch + 1) * MAX_BATCH_RECORDS,
                        ),
                        children: commit.children.slice(
                            batch * MAX_BATCH_RECORDS,
                            (batch + 1) * MAX_BATCH_RECORDS,
                        ),
                        state: last ? commit.state : task.state,
                        complete: last && commit.complete,
                    });
                }
                pages++;
            } catch (error) {
                if (signal.aborted) break;
                // A paused or interrupted read can resume at the same cursor without spending a retry
                if (
                    reads.aborted &&
                    !(error instanceof RedbarkApiError) &&
                    (stage === "pace" || stage === "request")
                )
                    break;
                const context = {
                    taskId: task.id,
                    cycleId: task.cycle_id,
                    accountId: profile.id,
                    providerOperation: task.spec.operation,
                    stage,
                    attempt: task.attempts + 1,
                };

                // Reload the durable revision next run rather than replaying an ambiguous commit
                if (
                    error instanceof ConsumerError &&
                    [
                        "database_operation_failed",
                        "lease_or_revision_lost",
                    ].includes(error.code)
                ) {
                    options.reportFailure?.(error, {
                        ...context,
                        action: "The run stops; the next run will reload the committed revision.",
                    });
                    throw error;
                }
                const api =
                    error instanceof RedbarkApiError ? error : undefined;
                if (api?.status === 429) {
                    // Leave the checkpoint intact so unaffected operations can continue
                    await deferRateLimit(store, credential, api, task.spec);
                    continue;
                }

                // Preserve provider backoff when bounded retries are still available
                const skip =
                    api?.status === 403 ||
                    api?.status === 404 ||
                    api?.status === 410;
                const retry =
                    task.attempts < MAX_RETRY_ATTEMPTS &&
                    ((api !== undefined &&
                        RETRYABLE_STATUSES.includes(api.status)) ||
                        (error instanceof RedbarkClientError &&
                            RETRYABLE_TRANSPORT_ERRORS.includes(error.code)));
                const code =
                    api?.error?.code ??
                    (error instanceof ConsumerError
                        ? error.code
                        : "upstream_request_failed");
                const retryAfterMs = Math.max(
                    RETRY_BASE_DELAY_MS * 2 ** task.attempts,
                    api?.metadata.retryAfterMs ?? 0,
                );
                options.reportFailure?.(error, {
                    ...context,
                    code,
                    status: api?.status,
                    upstreamRequestId: api?.requestId,
                    retryable: retry,
                    skipped: skip,
                    ...(retry ? { retryAfterMs } : {}),
                });
                await store.call("fail", {
                    ...common,
                    skip,
                    retry,
                    delay_seconds: Math.ceil(retryAfterMs / 1000),
                    code,
                    request_id: api?.requestId ?? null,
                });
                failures++;
                if (api?.status === 401)
                    throw new ConsumerError("credential_rejected", {
                        cause: error,
                    });
            }
        }

        // Count untouched tasks through the durable queue, including any newly discovered children
        if (!signal.aborted && options.budget?.aborted) {
            const finish = await store.call("finish", { account: profile.id });

            return { ...finish, pages, failures };
        }

        return { status: "pending", pages, failures };
    };

    let outcome:
        | { ok: true; value: Awaited<ReturnType<typeof consumePages>> }
        | { ok: false; error: unknown };
    try {
        outcome = { ok: true, value: await consumePages() };
    } catch (error) {
        outcome = {
            ok: false,
            error: lease.signal.aborted ? lease.signal.reason : error,
        };
    }

    // Stop renewal and await any pending heartbeat before releasing the lease
    finishing = true;
    clearTimeout(heartbeat);
    await renewal;

    // Keep the operation's original failure if the lease release also fails
    try {
        await store.call("release");
    } catch (error) {
        const lost =
            error instanceof ConsumerError &&
            error.code === "lease_or_revision_lost";
        if (outcome.ok && !lease.signal.aborted && !lost) throw error;
    }

    if (!outcome.ok) throw outcome.error;
    lease.signal.throwIfAborted();

    return outcome.value;
};
