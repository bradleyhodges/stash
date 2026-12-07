import { cancelled, ProError } from "./errors.js";

const DEFAULT_DEADLINE_MS = 10_000;

/**
 * Bounds service I/O even when an adapter does not cooperate with cancellation.
 *
 * @param task - The operation to run with a deadline-bound signal.
 * @param signal - The optional caller cancellation signal.
 * @param timeoutMs - The maximum time to wait in milliseconds.
 *
 * @returns The result if the adapter settles before cancellation or timeout.
 *
 * @throws {ProError} If the operation is cancelled or exceeds its deadline.
 */
export const withDeadline = async <T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
    timeoutMs: number = DEFAULT_DEADLINE_MS,
): Promise<T> => {
    cancelled(signal);

    // Forward caller cancellation without changing the caller's signal
    const controller = new AbortController();
    const abort = (): void => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    let rejectAbort: (() => void) | undefined;

    try {
        // Wake the waiter on abort even if the adapter never settles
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
        // Release listeners and stop any remaining cooperative work
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        if (rejectAbort)
            controller.signal.removeEventListener("abort", rejectAbort);
        controller.abort();
    }
};
