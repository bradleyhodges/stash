import { withDeadline } from "./deadline.js";
import { cancelled, ProError, type ProErrorCode, safeError } from "./errors.js";

interface MonitorService {
    heartbeat(signal?: AbortSignal): Promise<unknown>;
    refreshEntitlement(signal?: AbortSignal): Promise<unknown>;
}
export interface MonitorScheduler {
    now(): number;
    set(callback: () => void, delay: number): unknown;
    clear(handle: unknown): void;
}
const timers: MonitorScheduler = {
    now: Date.now,
    set(callback, delay) {
        const handle = setTimeout(callback, delay);
        handle.unref();

        return handle;
    },
    clear(handle) {
        clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
};
interface MonitorIssue {
    task: "heartbeat" | "entitlement";
    code: ProErrorCode;
    at: string;
}

/** Runs independently of database-backed jobs; construction starts no timer or I/O. */
export function createProMonitor(
    service: MonitorService,
    options: { scheduler?: MonitorScheduler } = {},
) {
    const scheduler = options.scheduler ?? timers;
    let running = false,
        closed = false,
        pauses = 0,
        handle: unknown,
        active: Promise<void> | null = null,
        controller: AbortController | undefined;
    let heartbeatAt = 0,
        entitlementAt = 0;
    let lastHeartbeatAt: string | null = null,
        lastEntitlementAt: string | null = null,
        lastIssue: MonitorIssue | null = null;
    function clear() {
        if (handle !== undefined) {
            scheduler.clear(handle);
            handle = undefined;
        }
    }
    function schedule() {
        if (!running || closed || pauses || active) return;
        clear();
        handle = scheduler.set(
            () => {
                handle = undefined;
                launch();
            },
            Math.max(0, Math.min(heartbeatAt, entitlementAt) - scheduler.now()),
        );
    }
    async function invoke(
        task: "heartbeat" | "entitlement",
        signal: AbortSignal,
    ) {
        const timeout = new AbortController(),
            timer = setTimeout(() => timeout.abort(), 45000);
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
    }
    function launch() {
        if (!running || closed || pauses || active) return;
        controller = new AbortController();
        const signal = controller.signal;
        const operation = (async () => {
            if (heartbeatAt <= scheduler.now()) {
                heartbeatAt = (Math.floor(scheduler.now() / 60000) + 1) * 60000;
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
                    (Math.floor(scheduler.now() / 3600000) + 1) * 3600000;
                await invoke("entitlement", signal);
            }
            // Skip missed slots after long I/O rather than burst catch-up requests.
            if (heartbeatAt <= scheduler.now())
                heartbeatAt = (Math.floor(scheduler.now() / 60000) + 1) * 60000;
        })();
        active = operation;
        void operation
            .finally(() => {
                active = null;
                controller = undefined;
                schedule();
            })
            .catch(() => {});
    }
    async function drain(signal?: AbortSignal) {
        controller?.abort();
        await withDeadline(
            async () => {
                await active;
            },
            signal,
            45000,
        );
    }
    const monitor = {
        start() {
            if (closed) throw new ProError("cancelled");
            if (running) return;
            running = true;
            heartbeatAt = scheduler.now();
            entitlementAt = scheduler.now();
            schedule();
        },
        async stop(settings: { signal?: AbortSignal } = {}) {
            running = false;
            clear();
            await drain(settings.signal);
        },
        /** Stops/drains monitor ticks only. The caller separately pauses ProService writes for capture. */
        async pause(settings: { signal?: AbortSignal } = {}) {
            cancelled(settings.signal);
            pauses++;
            clear();
            let released = false;
            const release = () => {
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
        async close() {
            closed = true;
            await monitor.stop();
        },
        getState: () => ({
            running,
            paused: pauses > 0,
            active: active !== null,
            lastHeartbeatAt,
            lastEntitlementAt,
            lastIssue: lastIssue ? { ...lastIssue } : null,
        }),
    };

    return monitor;
}
export type ProMonitor = ReturnType<typeof createProMonitor>;
