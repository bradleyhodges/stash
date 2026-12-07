/**
 * Stops waiting on cancellation while allowing the underlying work to settle independently.
 *
 * @param work - The work that may outlive this caller.
 * @param signal - The lifetime of the caller's wait.
 *
 * @returns The work's result if it settles before cancellation.
 *
 * @throws The work's error or the abort reason, whichever occurs first.
 */
export const waitUnlessAborted = async <T>(
    work: Promise<T>,
    signal: AbortSignal,
): Promise<T> => {
    signal.throwIfAborted();
    let abort: (() => void) | undefined;

    try {
        // Compete with a one-shot abort listener while the work is pending
        return await Promise.race([
            work,
            new Promise<never>((_resolve, reject) => {
                abort = () => reject(signal.reason);
                signal.addEventListener("abort", abort, { once: true });
            }),
        ]);
    } finally {
        // Release the listener when the work wins the race as well
        if (abort) signal.removeEventListener("abort", abort);
    }
};
