import type { createBackgroundServices } from "../background.js";

type Background = ReturnType<typeof createBackgroundServices>;

/**
 * Hold initial background writers until filesystem recovery has a durable outcome.
 * Releasing once does not couple Pro monitoring to later database readiness. Shutdown
 * permanently wins over a late reconciliation or repeated lifecycle migration attempt.
 */
export const createRecoveryBackgroundBarrier = (
    background: Background,
): Background & { reconciled(signal: AbortSignal): void } => {
    let requested = false;
    let reconciled = false;
    let started = false;
    let stopped = false;

    /** Both listen/start intent and successful recovery are required before scheduling work. */
    const startWhenAllowed = (): void => {
        if (!requested || !reconciled || started || stopped) return;
        started = true;
        background.start();
    };

    return {
        ...background,
        start() {
            requested = true;
            startWhenAllowed();
        },
        reconciled(signal) {
            signal.throwIfAborted();
            reconciled = true;
            startWhenAllowed();
        },
        stop() {
            stopped = true;
            background.stop();
        },
        close() {
            stopped = true;
            return background.close();
        },
    };
};
