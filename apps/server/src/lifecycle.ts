import { type SafeDiagnostic, safeDiagnostic } from "./diagnostics.js";

export interface RuntimeDependencies {
    probe(signal: AbortSignal): Promise<void>;
    migrate(signal: AbortSignal): Promise<void>;
    hasAdministrator(signal: AbortSignal): Promise<boolean>;
    close(): Promise<void>;
}

export interface RuntimeState {
    ready: boolean;
    phase: "starting" | "connectivity" | "migrations" | "ready" | "stopping";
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
    ) => void = () => {},
) {
    const state: RuntimeState = { ready: false, phase: "starting" };
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt: Promise<void> = Promise.resolve();
    let closing: Promise<void> | undefined;
    let started = false;
    let migrated = false;

    async function run() {
        let delay = options.healthIntervalMs;
        try {
            await dependencies.probe(abort.signal);
            if (abort.signal.aborted) return;
            if (!migrated) {
                state.phase = "migrations";
                await dependencies.migrate(abort.signal);
                if (abort.signal.aborted) return;
                migrated = true;
            }
            state.ready = true;
            state.phase = "ready";
        } catch (error) {
            if (abort.signal.aborted) return;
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
            report(failure, safeDiagnostic(error));
        } finally {
            if (!abort.signal.aborted) {
                timer = setTimeout(() => {
                    state.phase = migrated ? state.phase : "connectivity";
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
            }
        },
        stop,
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
