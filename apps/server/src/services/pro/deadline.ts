import { cancelled, ProError } from "./errors.js";

/** Bound injected I/O too: an adapter that ignores cancellation cannot block shutdown. */
export async function withDeadline<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    timeoutMs = 10_000,
): Promise<T> {
    cancelled(signal);
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    let rejectAbort: (() => void) | undefined;
    try {
        return await Promise.race([
            Promise.resolve().then(() => {
                cancelled(controller.signal);

                return task(controller.signal);
            }),
            new Promise<never>((_resolve, reject) => {
                rejectAbort = () =>
                    reject(
                        new ProError(
                            signal?.aborted ? "cancelled" : "request_timeout",
                        ),
                    );
                controller.signal.addEventListener("abort", rejectAbort, {
                    once: true,
                });
            }),
        ]);
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (rejectAbort)
            controller.signal.removeEventListener("abort", rejectAbort);
        controller.abort();
    }
}
