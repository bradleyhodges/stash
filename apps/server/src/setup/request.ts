import type { FastifyReply, FastifyRequest } from "fastify";

import { requestLifetime } from "../lib/request-lifetime.js";
import { SetupError } from "./errors.js";

/** Own the response lifetime: IncomingMessage.close also fires for a completed POST body. */
export function setupRequest(
    request: FastifyRequest,
    reply: FastifyReply,
    timeoutMs: number,
) {
    return requestLifetime(request, reply, {
        timeoutMs,
        onTimeout: () => {
            const error = new SetupError("unavailable", 503);
            void reply
                .code(error.status)
                .send({ code: error.code, error: error.message });
        },
    });
}
