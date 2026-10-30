import type { IncomingMessage } from "node:http";

import type { FastifyReply, FastifyRequest } from "fastify";

const deadlines = new WeakMap<
    IncomingMessage,
    (milliseconds: number) => void
>();

/**
 * Bound receipt of request bodies independently from socket idle/header limits.
 * A response alone does not clear this timer: rejected clients may still trickle
 * an unfinished body. Completion, abort, or connection closure releases it.
 */
export const startBodyDeadline = (
    request: FastifyRequest,
    reply: FastifyReply,
    milliseconds: number,
): void => {
    const raw = request.raw;
    if (raw.complete || raw.destroyed) return;
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = (): void => {
        clearTimeout(timer);
        deadlines.delete(raw);
        raw.off("end", cleanup);
        raw.off("aborted", cleanup);
        raw.off("close", cleanup);
    };
    const reset = (duration: number): void => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            cleanup();
            if (raw.complete || raw.destroyed) return;
            // Hijacked proxy replies cannot use Fastify's send path even before headers.
            if (reply.sent || reply.raw.headersSent || reply.raw.destroyed)
                raw.destroy();
            else {
                reply.raw.once("finish", () => raw.destroy());
                void reply
                    .code(408)
                    .header("Connection", "close")
                    .send({ error: "Request body timed out" });
            }
        }, duration);
        timer.unref();
    };
    deadlines.set(raw, reset);
    raw.once("end", cleanup);
    raw.once("aborted", cleanup);
    raw.once("close", cleanup);
    reset(milliseconds);
};

/** Called only after the recovery upload's origin, cookie and operation checks. */
export const extendRecoveryBodyDeadline = (
    request: FastifyRequest,
    milliseconds: number,
): void => {
    if (
        !Number.isFinite(milliseconds) ||
        milliseconds < 1 ||
        milliseconds > 2 * 60 * 60_000
    )
        throw new Error("Invalid recovery upload deadline");
    deadlines.get(request.raw)?.(milliseconds);
};
