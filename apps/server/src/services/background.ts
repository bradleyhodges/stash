import type { createJobRuntime } from "../jobs/scheduler.js";
import type { ProMonitor } from "./pro/monitor.js";
import type { ProService } from "./pro/service.js";

/** Own all background writers so maintenance and shutdown share one ordered barrier. */
export function createBackgroundServices(
    jobs: Pick<
        ReturnType<typeof createJobRuntime>,
        "start" | "stop" | "close" | "pause"
    >,
    monitor: Pick<ProMonitor, "start" | "stop" | "close" | "pause">,
    pro: Pick<ProService, "pause">,
) {
    let monitorStopping: Promise<void> | undefined;
    let closing: Promise<void> | undefined;
    const stop = () => {
        jobs.stop();
        monitorStopping ??= monitor.stop();
        // close awaits this promise and reports failure; stop is intentionally synchronous.
        void monitorStopping.catch(() => {});
    };

    return {
        start() {
            jobs.start();
            monitor.start();
        },
        stop,
        close() {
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
        async pause(context: { excludeRunId?: string; signal: AbortSignal }) {
            const releases: (() => void)[] = [];
            let released = false;
            const resume = () => {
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
}
