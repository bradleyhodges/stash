import { withDeadline } from "./deadline.js";
import { cancelled, ProError, type ProErrorCode, safeError } from "./errors.js";

const HEARTBEAT_INTERVAL_MS = 60_000;
const ENTITLEMENT_INTERVAL_MS = 3_600_000;
const MONITOR_DEADLINE_MS = 45_000;

interface MonitorService {
    heartbeat(signal?: AbortSignal): Promise<unknown>;
    refreshEntitlement(signal?: AbortSignal): Promise<unknown>;
}

export interface MonitorScheduler {
    now(): number;
    set(callback: () => void, delay: number): unknown;
    clear(handle: unknown): void;
}

const TIMERS: MonitorScheduler = {
    now: Date.now,
    /** Register a timer that will not prevent process shutdown. */
    set: (callback: () => void, delay: number): unknown => {
        const handle = setTimeout(callback, delay);
        handle.unref();

        return handle;
    },
    clear: (handle: unknown): void => {
        clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
};

interface MonitorIssue {
    task: "heartbeat" | "entitlement";
    code: ProErrorCode;
    at: string;
}

interface MonitorState {
    running: boolean;
    paused: boolean;
    active: boolean;
    lastHeartbeatAt: string | null;
    lastEntitlementAt: string | null;
    lastIssue: MonitorIssue | null;
}

export type ProMonitor = {
    /** Schedule both checks on the first tick. */
    start(): void;

    /** Drain the active tick and permit a later restart. */
    stop(settings?: { signal?: AbortSignal }): Promise<void>;

    /** Drain monitor work and return an idempotent release function. */
    pause(settings?: { signal?: AbortSignal }): Promise<() => void>;

    /** Drain the active tick and prohibit restarts. */
    close(): Promise<void>;

    /** Read the most recent successful checks and the current safe issue. */
    getState: () => MonitorState;
};

/**
 * Schedule instance health and entitlement checks independently of database-backed jobs.
 *
 * @param service - The Pro operations run by each tick.
 * @param options - An optional scheduler for deterministic timing.
 *
 * @returns A monitor that performs no I/O until started.
 */
export const createProMonitor = (
    service: MonitorService,
    options: { scheduler?: MonitorScheduler } = {},
): ProMonitor => {
    const scheduler = options.scheduler ?? TIMERS;
    let running = false;
    let closed = false;
    let pauses = 0;
    let handle: unknown;
    let active: Promise<void> | null = null;
    let controller: AbortController | undefined;

    let heartbeatAt = 0;
    let entitlementAt = 0;
    let lastHeartbeatAt: string | null = null,
        lastEntitlementAt: string | null = null,
        lastIssue: MonitorIssue | null = null;

    const clear = (): void => {
        if (handle === undefined) return;

        scheduler.clear(handle);
        handle = undefined;
    };

    /** Wait for the next due time only when no tick or maintenance pause owns the monitor. */
    const schedule = (): void => {
        if (!running || closed || pauses || active) return;
        clear();
        handle = scheduler.set(
            () => {
                handle = undefined;
                launch();
            },
            Math.max(0, Math.min(heartbeatAt, entitlementAt) - scheduler.now()),
        );
    };

    /** Bound each service check and retain only its most recent safe outcome. */
    const invoke = async (
        task: "heartbeat" | "entitlement",
        signal: AbortSignal,
    ): Promise<void> => {
        const timeout = new AbortController();
        const timer = setTimeout(() => timeout.abort(), MONITOR_DEADLINE_MS);
        timer.unref();
        try {
            const combined = AbortSignal.any([signal, timeout.signal]);
            if (task === "heartbeat") await service.heartbeat(combined);
            else await service.refreshEntitlement(combined);
            cancelled(combined);
            const at = new Date(scheduler.now()).toISOString();
            if (task === "heartbeat") lastHeartbeatAt = at;
            else lastEntitlementAt = at;
            if (lastIssue?.task === task) lastIssue = null;
        } catch (raw) {
            const error = safeError(raw);
            if (!signal.aborted && error.code !== "not_activated")
                lastIssue = {
                    task,
                    code: timeout.signal.aborted
                        ? "request_timeout"
                        : error.code,
                    at: new Date(scheduler.now()).toISOString(),
                };
        } finally {
            clearTimeout(timer);
            timeout.abort();
        }
    };

    /** Run the due checks in a single tick and defer scheduling until both have settled. */
    const launch = (): void => {
        if (!running || closed || pauses || active) return;
        controller = new AbortController();
        const signal = controller.signal;
        const operation = (async () => {
            if (heartbeatAt <= scheduler.now()) {
                heartbeatAt =
                    (Math.floor(scheduler.now() / HEARTBEAT_INTERVAL_MS) + 1) *
                    HEARTBEAT_INTERVAL_MS;
                await invoke("heartbeat", signal);
            }
            if (
                running &&
                !closed &&
                !pauses &&
                !signal.aborted &&
                entitlementAt <= scheduler.now()
            ) {
                entitlementAt =
                    (Math.floor(scheduler.now() / ENTITLEMENT_INTERVAL_MS) +
                        1) *
                    ENTITLEMENT_INTERVAL_MS;
                await invoke("entitlement", signal);
            }
            // Advance past any heartbeat slots missed during slow I/O
            if (heartbeatAt <= scheduler.now())
                heartbeatAt =
                    (Math.floor(scheduler.now() / HEARTBEAT_INTERVAL_MS) + 1) *
                    HEARTBEAT_INTERVAL_MS;
        })();
        active = operation;
        void operation
            .finally(() => {
                active = null;
                controller = undefined;
                schedule();
            })
            .catch(() => {});
    };

    /** Cancel the active tick and bound how long its caller waits for it to settle. */
    const drain = async (signal?: AbortSignal): Promise<void> => {
        controller?.abort();
        await withDeadline(
            async () => {
                await active;
            },
            signal,
            MONITOR_DEADLINE_MS,
        );
    };

    const monitor: ProMonitor = {
        /** Run both checks immediately on the first tick after start. */
        start: (): void => {
            if (closed) throw new ProError("cancelled");
            if (running) return;
            running = true;
            heartbeatAt = scheduler.now();
            entitlementAt = scheduler.now();
            schedule();
        },

        /** Drain in-flight work while allowing the monitor to be started again. */
        stop: async (
            settings: { signal?: AbortSignal } = {},
        ): Promise<void> => {
            running = false;
            clear();
            await drain(settings.signal);
        },

        /** Drain monitor ticks while the caller separately coordinates any Pro service writes. */
        pause: async (
            settings: { signal?: AbortSignal } = {},
        ): Promise<() => void> => {
            cancelled(settings.signal);
            pauses++;
            clear();
            let released = false;

            /** Release this caller's pause once and reschedule if the monitor is available. */
            const release = (): void => {
                if (released) return;
                released = true;
                pauses--;
                schedule();
            };
            try {
                await drain(settings.signal);

                return release;
            } catch (error) {
                release();
                throw error;
            }
        },

        /** Prevent future ticks and wait for the current one to settle. */
        close: async (): Promise<void> => {
            closed = true;
            await monitor.stop();
        },

        /** Copy the last issue so callers cannot mutate monitor state. */
        getState: (): MonitorState => ({
            running,
            paused: pauses > 0,
            active: active !== null,
            lastHeartbeatAt,
            lastEntitlementAt,
            lastIssue: lastIssue ? { ...lastIssue } : null,
        }),
    };

    return monitor;
};
