import type { IncomingMessage } from "node:http";
import type { FastifyReply, FastifyRequest } from "fastify";

const MAX_RECOVERY_BODY_DEADLINE_MS = 2 * 60 * 60_000;

const deadlines = new WeakMap<
    IncomingMessage,
    (milliseconds: number) => void
>();

/**
 * Bounds body receipt independently of socket idle and header deadlines.
 *
 * The timer stays active after an early response because the client may still
 * be sending the body. Completion, abort or connection closure releases it.
 *
 * @param request - The request whose body must complete within the deadline.
 * @param reply - The reply to send a timeout through if still writable.
 * @param milliseconds - The initial body deadline in milliseconds.
 */
export const startBodyDeadline = (
    request: FastifyRequest,
    reply: FastifyReply,
    milliseconds: number,
): void => {
    const raw = request.raw;
    if (raw.complete || raw.destroyed) return;

    let timer: ReturnType<typeof setTimeout>;

    /** Removes the timer and its request listeners after the body settles. */
    const cleanup = (): void => {
        clearTimeout(timer);
        deadlines.delete(raw);
        raw.off("end", cleanup);
        raw.off("aborted", cleanup);
        raw.off("close", cleanup);
    };

    /** Replaces the timer when an authenticated recovery upload needs more time. */
    const reset = (duration: number): void => {
        clearTimeout(timer);
        timer = setTimeout(() => {
            cleanup();
            if (raw.complete || raw.destroyed) return;

            // Hijacked proxy replies cannot use Fastify's send path even before headers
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

    // Track the current timer until the raw body finishes or its connection ends
    deadlines.set(raw, reset);
    raw.once("end", cleanup);
    raw.once("aborted", cleanup);
    raw.once("close", cleanup);
    reset(milliseconds);
};

/**
 * Extends an active deadline after the recovery upload's authorization checks have passed.
 *
 * @param request - The authorized recovery upload.
 * @param milliseconds - The replacement duration in milliseconds.
 *
 * @throws {Error} If the duration is outside the supported bounds.
 */
export const extendRecoveryBodyDeadline = (
    request: FastifyRequest,
    milliseconds: number,
): void => {
    if (
        !Number.isFinite(milliseconds) ||
        milliseconds < 1 ||
        milliseconds > MAX_RECOVERY_BODY_DEADLINE_MS
    )
        throw new Error("Invalid recovery upload deadline");

    deadlines.get(request.raw)?.(milliseconds);
};
