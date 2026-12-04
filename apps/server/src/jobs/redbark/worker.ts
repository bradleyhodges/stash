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

export interface WorkerOptions {
    client: RedbarkClient;
    credentialId: string;
    /** Locate older persisted gates for the same provider key during the leased profile check. */
    legacyCredentialId: string;
    store: Store;
    baseUrl: string;
    enqueue: boolean;
    signal: AbortSignal;
    /** Allow deterministic scheduling tests. */
    pause?: (ms: number, signal: AbortSignal) => Promise<void>;
    now?: () => number;
    reportFailure?: JobFailureReporter;
}

/** Bounded, sequential, checkpointed worker. Pending work survives crashes and deployment restarts. */
export const consume = async (options: WorkerOptions) => {
    const { store, client, credentialId: credential } = options;
    options.signal.throwIfAborted();
    const acquired = await store.call("acquire");
    if (!acquired.acquired) return { status: "busy" };

    const lease = new AbortController();
    const signal = AbortSignal.any([options.signal, lease.signal]);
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
        (async (ms, signal) => {
            await sleep(ms, undefined, { signal });
        });
    const nextAllowed: Record<string, number> = {};
    let pages = 0;
    let failures = 0;
    /** Page and checkpoint while this invocation owns the renewable database fence. */
    const consumePages = async () => {
        // Charge the profile read to the cheap tier and honour an earlier process's cooldown.
        const gate = await store.call("profile", {
            credential,
            legacy_credential: options.legacyCredentialId,
            enqueue: options.enqueue,
        });
        if (gate.deferred)
            return { status: "deferred", pages, failures, deferred: 1 };
        nextAllowed.cheap = now() + 1100;

        let profile: Account;
        try {
            profile = await client.getMe({}, { signal });
        } catch (error) {
            if (!(error instanceof RedbarkApiError) || error.status !== 429)
                throw error;
            await deferRateLimit(store, credential, error);

            return { status: "deferred", pages, failures, deferred: 1 };
        }
        signal.throwIfAborted();
        if (!profile.id || profile.object !== "account")
            throw new ConsumerError("invalid_account_profile");
        if (gate.enqueue)
            await store.call("enqueue", {
                credential,
                profile: sanitize(profile),
                jobs: roots(),
            });
        while (!signal.aborted) {
            const next = await store.call("next", {
                account: profile.id,
                credential,
            });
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
                // Below per-key documented ceilings (cheap 60/min; mid/heavy 30/min).
                const delay = Math.max(0, (nextAllowed[tier] ?? 0) - now());
                if (delay) await pause(delay, signal);
                nextAllowed[tier] = now() + (tier === "cheap" ? 1100 : 2100);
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
                    { signal },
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
                // Non-paginated resources can exceed a normal API page. Bound each
                // database write; only the final batch advances the upstream cursor.
                const batches = Math.max(
                    1,
                    Math.ceil(
                        Math.max(
                            commit.records.length,
                            commit.children.length,
                        ) / 500,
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
                            batch * 500,
                            (batch + 1) * 500,
                        ),
                        children: commit.children.slice(
                            batch * 500,
                            (batch + 1) * 500,
                        ),
                        state: last ? commit.state : task.state,
                        complete: last && commit.complete,
                    });
                }
                pages++;
            } catch (error) {
                if (signal.aborted) break;
                const context = {
                    taskId: task.id,
                    cycleId: task.cycle_id,
                    accountId: profile.id,
                    providerOperation: task.spec.operation,
                    stage,
                    attempt: task.attempts + 1,
                };
                // An ambiguous database response must end the invocation; the next run
                // reloads the committed revision instead of marking an already-saved page failed.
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
                    // Leave the checkpoint untouched; the queue can still select unaffected operations.
                    await deferRateLimit(store, credential, api, task.spec);
                    continue;
                }
                const skip =
                    api?.status === 403 ||
                    api?.status === 404 ||
                    api?.status === 410;
                const retry =
                    task.attempts < 4 &&
                    ((api !== undefined &&
                        [500, 502, 503, 504, 424].includes(api.status)) ||
                        (error instanceof RedbarkClientError &&
                            ["network", "timeout"].includes(error.code)));
                const code =
                    api?.error?.code ??
                    (error instanceof ConsumerError
                        ? error.code
                        : "upstream_request_failed");
                const retryAfterMs = Math.max(
                    60_000 * 2 ** task.attempts,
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
    finishing = true;
    clearTimeout(heartbeat);
    await renewal;

    // A late lease loss or cleanup failure cannot replace an earlier operation failure.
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
