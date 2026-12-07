import type { createJobRuntime } from "../jobs/scheduler.js";
import type { ProMonitor } from "./pro/monitor.js";
import type { ProService } from "./pro/service.js";

type Jobs = Pick<
    ReturnType<typeof createJobRuntime>,
    "start" | "stop" | "close" | "pause"
>;

type PauseContext = { excludeRunId?: string; signal: AbortSignal };

interface BackgroundServices {
    start: () => void;
    stop: () => void;
    close: () => Promise<void>;
    pause: (context: PauseContext) => Promise<() => void>;
}

/**
 * Coordinates the background writers that maintenance and shutdown must drain.
 *
 * @param jobs - The scheduled job runtime.
 * @param monitor - The instance's Pro monitor.
 * @param pro - The Pro service that also writes state.
 *
 * @returns Lifecycle controls and a pause operation that returns a resume callback.
 */
export const createBackgroundServices = (
    jobs: Jobs,
    monitor: Pick<ProMonitor, "start" | "stop" | "close" | "pause">,
    pro: Pick<ProService, "pause">,
): BackgroundServices => {
    let monitorStopping: Promise<void> | undefined;
    let closing: Promise<void> | undefined;
    /** Stops scheduling without waiting for active work to drain. */
    const stop = (): void => {
        jobs.stop();
        monitorStopping ??= monitor.stop();
        // Closing awaits the same promise and reports any failure
        void monitorStopping.catch(() => {});
    };

    return {
        start: (): void => {
            jobs.start();
            monitor.start();
        },
        stop,
        /** Drains the writers once and collects failures from every service. */
        close: (): Promise<void> => {
            closing ??= (async () => {
                stop();

                const results = await Promise.allSettled([
                    jobs.close(),
                    monitorStopping,
                    monitor.close(),
                ]);
                const failures = results.filter(
                    (result) => result.status === "rejected",
                );

                if (failures.length)
                    throw new AggregateError(
                        failures.map((result) => result.reason),
                        "Background services could not close",
                    );
            })();

            return closing;
        },
        /** Pauses writers for maintenance, then unwinds in reverse acquisition order. */
        pause: async (context: PauseContext): Promise<() => void> => {
            const releases: (() => void)[] = [];
            let released = false;
            const resume = (): void => {
                if (released) return;
                released = true;
                for (const release of releases.reverse()) release();
            };

            try {
                releases.push(await jobs.pause(context));
                releases.push(await monitor.pause({ signal: context.signal }));
                releases.push(await pro.pause({ signal: context.signal }));
                context.signal.throwIfAborted();

                return resume;
            } catch (error) {
                resume();
                throw error;
            }
        },
    };
};
