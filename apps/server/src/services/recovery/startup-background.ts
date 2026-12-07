import type { createBackgroundServices } from "../background.js";

type Background = ReturnType<typeof createBackgroundServices>;

/**
 * Hold initial background writers until filesystem recovery has a durable outcome.
 *
 * @param background - The job scheduler and other background services.
 *
 * @returns The same service lifecycle plus a recovery outcome notification.
 *
 * @remarks Shutdown permanently wins over a late reconciliation or a repeated start.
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
        start: (): void => {
            requested = true;
            startWhenAllowed();
        },
        reconciled: (signal: AbortSignal): void => {
            signal.throwIfAborted();
            reconciled = true;
            startWhenAllowed();
        },
        stop: (): void => {
            stopped = true;
            background.stop();
        },
        close: (): Promise<void> => {
            stopped = true;
            return background.close();
        },
    };
};
