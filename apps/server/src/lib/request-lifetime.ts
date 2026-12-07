import type { FastifyReply, FastifyRequest } from "fastify";

type LifetimeOptions = { timeoutMs: number; onTimeout: () => void };

type RequestLifetime = { signal: AbortSignal; cleanup: () => void };

/**
 * Cancels request work when the client disconnects or the handler exceeds its deadline.
 *
 * @param request - The request whose body may finish before the handler.
 * @param reply - The response that owns the connection after body receipt.
 * @param options - The handler deadline and callback for an unsent reply.
 *
 * @returns The signal for handler work and the cleanup to call when it finishes.
 */
export const requestLifetime = (
    request: FastifyRequest,
    reply: FastifyReply,
    options: LifetimeOptions,
): RequestLifetime => {
    const controller = new AbortController();

    const abort = (): void => controller.abort();

    const disconnected = (): void => {
        if (!reply.raw.writableFinished) abort();
        cleanup();
    };

    // Keep the deadline independent of the incoming body's completion
    const timer = setTimeout(() => {
        controller.abort(new DOMException("Request timed out", "TimeoutError"));
        if (!reply.sent) options.onTimeout();
        cleanup();
    }, options.timeoutMs);
    timer.unref();

    /** Releases listeners and the deadline when the handler or response completes. */
    const cleanup = (): void => {
        clearTimeout(timer);
        request.raw.off("aborted", abort);
        reply.raw.off("close", disconnected);
    };

    // IncomingMessage.close also fires after a successful read, so use the response to track disconnects
    request.raw.once("aborted", abort);
    reply.raw.once("close", disconnected);
    if (request.raw.aborted || reply.raw.destroyed) abort();

    return { signal: controller.signal, cleanup };
};
