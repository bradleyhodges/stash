import type { FastifyReply, FastifyRequest } from "fastify";

import { SetupError } from "./errors.js";

/** Own the response lifetime: IncomingMessage.close also fires for a completed POST body. */
export function setupRequest(
    request: FastifyRequest,
    reply: FastifyReply,
    timeoutMs: number,
) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const disconnected = () => {
        if (!reply.raw.writableFinished) abort();
        cleanup();
    };
    const timer = setTimeout(() => {
        abort();
        if (!reply.sent) {
            const error = new SetupError("unavailable", 503);
            void reply
                .code(error.status)
                .send({ code: error.code, error: error.message });
        }
    }, timeoutMs);
    timer.unref();
    function cleanup() {
        clearTimeout(timer);
        request.raw.off("aborted", abort);
        reply.raw.off("close", disconnected);
    }
    request.raw.once("aborted", abort);
    reply.raw.once("close", disconnected);
    if (request.raw.aborted || reply.raw.destroyed) abort();

    return { signal: controller.signal, cleanup };
}
