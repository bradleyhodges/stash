import type { FastifyReply, FastifyRequest } from "fastify";
import { requestLifetime } from "../lib/request-lifetime.js";
import { SetupError } from "./errors.js";

/**
 * Tracks setup work until the response finishes, the client disconnects or the deadline expires.
 *
 * @param request - The request whose body may finish before setup work completes.
 * @param reply - The response that owns the connection after body receipt.
 * @param timeoutMs - The deadline for the selected setup route in milliseconds.
 *
 * @returns The request signal and the cleanup for a completed response.
 */
export const setupRequest = (
    request: FastifyRequest,
    reply: FastifyReply,
    timeoutMs: number,
): ReturnType<typeof requestLifetime> =>
    requestLifetime(request, reply, {
        timeoutMs,
        onTimeout: () => {
            // Send the public setup error while cancellation unwinds the handler
            const error = new SetupError("unavailable", 503);
            void reply
                .code(error.status)
                .send({ code: error.code, error: error.message });
        },
    });
