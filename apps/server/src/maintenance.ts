import { randomUUID } from "node:crypto";

import { waitUnlessAborted } from "./lib/abort.js";

export type MaintenanceCode =
    | "unsupported"
    | "busy"
    | "unavailable"
    | "cancelled"
    | "deadline_exceeded"
    | "snapshot_failed"
    | "recovery_required"
    | "resume_failed";
export class MaintenanceError extends Error {
    constructor(readonly code: MaintenanceCode) {
        super(
            code === "unsupported"
                ? "Consistent snapshots require the supervised application runtime."
                : code === "recovery_required"
                  ? "Restoration requires recovery before the application can resume."
                  : "The application snapshot could not complete safely.",
        );
        this.name = "MaintenanceError";
    }
}
export interface WebControl {
    readonly supported: boolean;
    pause(token: string, signal: AbortSignal): Promise<void>;
    resume(token: string, signal: AbortSignal): Promise<void>;
    close(): void;
}
interface Options {
    isReady(): boolean;
    web: WebControl;
    pauseJobs(options: {
        excludeRunId?: string;
        signal: AbortSignal;
    }): Promise<() => void>;
    pauseLifecycle(signal: AbortSignal): Promise<() => void>;
    pauseProxy(signal: AbortSignal): Promise<() => void>;
    quiesceDatabase(signal: AbortSignal): Promise<void>;
    drainMs?: number;
    snapshotMs?: number;
    resumeMs?: number;
    report?(code: MaintenanceCode): void;
}

/** An admission barrier independent of health readiness, held until capture really settles. */
export function createMaintenance(options: Options) {
    const state: {
        active: boolean;
        phase:
            | "idle"
            | "draining"
            | "capturing"
            | "resuming"
            | "failed"
            | "stopping";
    } = { active: false, phase: "idle" };
    const work = new Set<Promise<void>>();
    const stopping = new AbortController();
    let running: Promise<unknown> | undefined;
    let closing: Promise<void> | undefined;

    function enter() {
        if (state.active || stopping.signal.aborted)
            throw new MaintenanceError("busy");
        let finish!: () => void;
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        });
        work.add(pending);

        return () => {
            work.delete(pending);
            finish();
        };
    }
    function snapshot<T>(
        operation: (signal: AbortSignal) => Promise<T>,
        signal: AbortSignal,
        context: { excludeRunId?: string } = {},
    ): Promise<T> {
        if (signal.aborted || stopping.signal.aborted)
            return Promise.reject(new MaintenanceError("cancelled"));
        if (!options.web.supported)
            return Promise.reject(new MaintenanceError("unsupported"));
        if (state.active || running)
            return Promise.reject(new MaintenanceError("busy"));
        if (!options.isReady())
            return Promise.reject(new MaintenanceError("unavailable"));
        state.active = true;
        state.phase = "draining";
        const token = randomUUID();
        const deadline = new AbortController();
        const combined = AbortSignal.any([
            signal,
            stopping.signal,
            deadline.signal,
        ]);
        let timer = setTimeout(
            () => deadline.abort(),
            options.drainMs ?? 30_000,
        );
        const releases: (() => void)[] = [];
        let webAttempted = false;
        const pending = (async () => {
            let outcome:
                | { ok: true; value: T }
                | { ok: false; error: MaintenanceError };
            try {
                releases.push(
                    await options.pauseJobs({ ...context, signal: combined }),
                );
                releases.push(await options.pauseLifecycle(combined));
                releases.push(await options.pauseProxy(combined));
                await waitUnlessAborted(Promise.all([...work]), combined);
                combined.throwIfAborted();
                if (!options.isReady())
                    throw new MaintenanceError("unavailable");
                webAttempted = true;
                await options.web.pause(token, combined);
                await options.quiesceDatabase(combined);
                combined.throwIfAborted();
                clearTimeout(timer);
                timer = setTimeout(
                    () => deadline.abort(),
                    options.snapshotMs ?? 15 * 60_000,
                );
                state.phase = "capturing";
                // Never race this promise: ignored cancellation is not proof that file/DB I/O stopped.
                const value = await operation(combined);
                combined.throwIfAborted();
                outcome = { ok: true, value };
            } catch (error) {
                const code =
                    error instanceof MaintenanceError &&
                    error.code === "recovery_required"
                        ? "recovery_required"
                        : stopping.signal.aborted || signal.aborted
                          ? "cancelled"
                          : deadline.signal.aborted
                            ? "deadline_exceeded"
                            : error instanceof MaintenanceError
                              ? error.code
                              : "snapshot_failed";
                outcome = { ok: false, error: new MaintenanceError(code) };
            }
            clearTimeout(timer);
            // Uncertain database/file commits must be reconciled before any application writer restarts.
            let resumed =
                outcome.ok || outcome.error.code !== "recovery_required";
            if (resumed && webAttempted && !stopping.signal.aborted) {
                state.phase = "resuming";
                const resumeAbort = new AbortController();
                const resumeTimer = setTimeout(
                    () => resumeAbort.abort(),
                    options.resumeMs ?? 60_000,
                );
                try {
                    await options.web.resume(token, resumeAbort.signal);
                } catch {
                    resumed = false;
                    outcome = {
                        ok: false,
                        error: new MaintenanceError("resume_failed"),
                    };
                } finally {
                    clearTimeout(resumeTimer);
                }
            }
            if (resumed || stopping.signal.aborted)
                for (const release of releases.reverse()) release();
            state.phase = stopping.signal.aborted
                ? "stopping"
                : resumed
                  ? "idle"
                  : "failed";
            state.active = stopping.signal.aborted || !resumed;
            if (!outcome.ok) {
                options.report?.(outcome.error.code);
                throw outcome.error;
            }

            return outcome.value;
        })();
        running = pending;
        void pending
            .finally(() => {
                if (running === pending) running = undefined;
            })
            .catch(() => {});

        return pending;
    }
    function stop() {
        state.active = true;
        state.phase = "stopping";
        stopping.abort();
    }

    return {
        state,
        enter,
        snapshot,
        stop,
        async trackOperation<T>(operation: () => Promise<T>): Promise<T> {
            const release = enter();
            try {
                return await operation();
            } finally {
                release();
            }
        },
        close() {
            closing ??= (async () => {
                stop();
                await running?.catch(() => {});
                // A disconnected socket does not prove its handler stopped using shared resources.
                await Promise.all([...work]);
                options.web.close();
            })();

            return closing;
        },
    };
}
