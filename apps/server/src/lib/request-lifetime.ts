import type { FastifyReply, FastifyRequest } from "fastify";

/** Keep work alive after the POST body ends; cancel only on response disconnect or the handler deadline. */
export const requestLifetime = (
    request: FastifyRequest,
    reply: FastifyReply,
    options: { timeoutMs: number; onTimeout: () => void },
): { signal: AbortSignal; cleanup: () => void } => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const disconnected = () => {
        if (!reply.raw.writableFinished) abort();
        cleanup();
    };
    const timer = setTimeout(() => {
        controller.abort(new DOMException("Request timed out", "TimeoutError"));
        if (!reply.sent) options.onTimeout();
        cleanup();
    }, options.timeoutMs);
    timer.unref();

    /** Release listeners and the deadline when the handler or response completes. */
    const cleanup = () => {
        clearTimeout(timer);
        request.raw.off("aborted", abort);
        reply.raw.off("close", disconnected);
    };

    // IncomingMessage.close also fires after a successful body read; the response owns the connection lifetime.
    request.raw.once("aborted", abort);
    reply.raw.once("close", disconnected);
    if (request.raw.aborted || reply.raw.destroyed) abort();

    return { signal: controller.signal, cleanup };
};
