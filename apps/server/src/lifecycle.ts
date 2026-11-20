import { type SafeDiagnostic, safeDiagnostic } from "./diagnostics.js";
import { waitUnlessAborted } from "./lib/abort.js";
import { createStartupProgress, type StartupUpdate } from "./startup.js";

export interface RuntimeDependencies {
    probe(signal: AbortSignal): Promise<void>;
    migrate(
        signal: AbortSignal,
        progress?: (update: StartupUpdate) => void,
    ): Promise<void>;
    webReady?(signal: AbortSignal): Promise<boolean>;
    hasAdministrator(signal: AbortSignal): Promise<boolean>;
    quiesceWeb?(signal: AbortSignal): Promise<void>;
    close(): Promise<void>;
}

export interface RuntimeState {
    ready: boolean;
    phase:
        | "starting"
        | "connectivity"
        | "migrations"
        | "web"
        | "ready"
        | "stopping";
}

interface LifecycleOptions {
    connectivityRetryMs: number;
    migrationRetryMs: number;
    healthIntervalMs: number;
    shutdownTimeoutMs: number;
}

/** A single sequential loop owns readiness, migration retries and resource shutdown. */
export function createLifecycle(
    dependencies: RuntimeDependencies,
    options: LifecycleOptions,
    report: (
        phase: RuntimeState["phase"],
        diagnostic: SafeDiagnostic,
        error?: unknown,
        retryAfterMs?: number,
    ) => void = () => {},
) {
    const state: RuntimeState = { ready: false, phase: "starting" };
    const progress = createStartupProgress();
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt: Promise<void> = Promise.resolve();
    let closing: Promise<void> | undefined;
    let started = false;
    let migrated = false;
    const pauses = new Set<symbol>();

    async function run() {
        let delay = options.healthIntervalMs;
        try {
            if (pauses.size > 0) return;
            await dependencies.probe(abort.signal);
            if (abort.signal.aborted) return;
            if (!migrated) {
                state.phase = "migrations";
                progress.phase("migrations");
                await dependencies.migrate(abort.signal, progress.update);
                if (abort.signal.aborted) return;
                migrated = true;
            }
            if (!state.ready && dependencies.webReady) {
                state.phase = "web";
                progress.phase("web");
                if (!(await dependencies.webReady(abort.signal))) {
                    delay = 1000;
                    return;
                }
                if (abort.signal.aborted) return;
            }
            state.ready = true;
            state.phase = "ready";
            progress.finish();
        } catch (error) {
            if (abort.signal.aborted) return;
            const wasReady = state.ready;
            state.ready = false;
            migrated = false;
            const failure =
                state.phase === "migrations" ? "migrations" : "connectivity";
            state.phase = failure;
            delay =
                failure === "migrations"
                    ? Math.max(
                          options.migrationRetryMs,
                          options.connectivityRetryMs,
                      )
                    : options.connectivityRetryMs;
            report(failure, safeDiagnostic(error), error, delay);
            if (failure === "connectivity")
                progress.reset({ preserveElapsed: !wasReady });
            progress.retry(delay);
        } finally {
            if (!abort.signal.aborted) {
                timer = setTimeout(() => {
                    state.phase = migrated ? state.phase : "connectivity";
                    if (!migrated) {
                        progress.reset({ preserveElapsed: true });
                    }
                    attempt = run();
                }, delay);
                timer.unref();
            }
        }
    }

    function stop() {
        state.ready = false;
        state.phase = "stopping";
        abort.abort();
        clearTimeout(timer);
    }

    return {
        state,
        progress,
        signal: abort.signal,
        start() {
            if (started || abort.signal.aborted) return;
            started = true;
            state.phase = "connectivity";
            attempt = run();
        },
        waitForAttempt: () => attempt,
        markUnavailable() {
            if (!abort.signal.aborted) {
                migrated = false;
                state.ready = false;
                state.phase = "connectivity";
                progress.reset();
            }
        },
        stop,
        async pause(signal: AbortSignal) {
            signal.throwIfAborted();
            const token = Symbol("snapshot");
            pauses.add(token);
            const resume = () => {
                pauses.delete(token);
            };
            try {
                await waitUnlessAborted(attempt, signal);

                return resume;
            } catch (error) {
                resume();
                throw error;
            }
        },
        close(graceMs = options.shutdownTimeoutMs) {
            if (closing) return closing;
            stop();
            closing = (async () => {
                let timeout: ReturnType<typeof setTimeout> | undefined;
                try {
                    await Promise.race([
                        dependencies.close(),
                        new Promise<never>((_resolve, reject) => {
                            timeout = setTimeout(
                                () =>
                                    reject(
                                        new Error("Core shutdown timed out"),
                                    ),
                                graceMs,
                            );
                        }),
                    ]);
                } finally {
                    clearTimeout(timeout);
                }
            })();

            return closing;
        },
    };
}

export type Lifecycle = ReturnType<typeof createLifecycle>;
