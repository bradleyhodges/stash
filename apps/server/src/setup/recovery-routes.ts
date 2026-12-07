import { randomBytes } from "node:crypto";
import { Readable, Transform } from "node:stream";
import {
    isSecureRecoveryOrigin,
    MAX_RECOVERY_UPLOAD_BYTES,
    recoveryInputSchema,
    recoveryStatusSchema,
} from "@repo/setup/recovery";
import { credentialEnvelope } from "@repo/shared/recovery-key-transport.ts";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { extendRecoveryBodyDeadline } from "../lib/body-deadline.js";
import type { credentialRecipients } from "../lib/credential-recipients.js";
import {
    type RecoveryService,
    RecoveryServiceError,
} from "../services/recovery/service-contract.js";
import { SetupError } from "./errors.js";
import { readSetupCookie } from "./security.js";

const RECOVERY_COOKIE_NAME = "stashRecovery";
const RECOVERY_COOKIE_MAX_AGE_SECONDS = 7_200;
const RECOVERY_UPLOAD_MEDIA_TYPE = "application/octet-stream";

/**
 * Issues or renews the browser capability used to poll recovery.
 *
 * @param request - The incoming request carrying any existing capability cookie.
 * @param origin - The canonical setup origin.
 *
 * @returns The cookie header to send before admission, so a lost admission response can still be polled.
 */
export const recoveryCookie = (
    request: FastifyRequest,
    origin: string,
): string => {
    const saved = readSetupCookie(request, RECOVERY_COOKIE_NAME);
    const token = validToken(saved) ? saved : randomBytes(32).toString("hex");

    return `${RECOVERY_COOKIE_NAME}=${token}; Path=/_core/setup; HttpOnly; SameSite=Strict; Max-Age=${RECOVERY_COOKIE_MAX_AGE_SECONDS}${origin.startsWith("https://") ? "; Secure" : ""}`;
};

interface Options {
    service: RecoveryService;
    signal(request: FastifyRequest): AbortSignal;
    origin(request: FastifyRequest): string;
    recipients: ReturnType<typeof credentialRecipients>;
    uploadTimeoutMs: number;
}

/**
 * Exposes first-run recovery admission, polling, cancellation and bounded uploads.
 *
 * @param options - The recovery service, setup request utilities and upload deadline.
 *
 * @returns The plugin registered inside the setup origin and rate-limit gates.
 */
export const recoveryRoutes =
    (options: Options): FastifyPluginAsync =>
    async (scope) => {
        const uploads = new WeakMap<
            FastifyRequest,
            { token: string; size: number }
        >();

        // Preserve public failure codes while keeping internal recovery errors out of responses
        scope.setErrorHandler((error, _request, reply) => {
            if (error instanceof SetupError) {
                if (error.status === 429) reply.header("Retry-After", "60");
                return reply
                    .code(error.status)
                    .send({ code: error.code, error: error.message });
            }
            const clientStatus =
                typeof error === "object" &&
                error !== null &&
                "statusCode" in error &&
                [400, 413, 415].includes(Number(error.statusCode))
                    ? Number(error.statusCode)
                    : null;
            const code =
                error instanceof RecoveryServiceError
                    ? error.code
                    : clientStatus === 413
                      ? "too_large"
                      : clientStatus
                        ? "invalid_input"
                        : "unavailable";
            const status =
                clientStatus ??
                (code === "access_denied"
                    ? 403
                    : [
                            "invalid_input",
                            "insecure_recovery_transport",
                            "invalid_backup",
                            "wrong_key",
                        ].includes(code)
                      ? 400
                      : code === "too_large"
                        ? 413
                        : [
                                "busy",
                                "configured",
                                "cancelled",
                                "recovery_recipient_expired",
                            ].includes(code)
                          ? 409
                          : code === "no_backup"
                            ? 404
                            : 503);
            return reply
                .code(status)
                .send({ code, error: "Recovery could not complete." });
        });

        // Leave archive bodies unbuffered so the service can consume a bounded stream
        scope.addContentTypeParser(
            RECOVERY_UPLOAD_MEDIA_TYPE,
            (_request, payload, done) => done(null, payload),
        );

        scope.post(
            "/recipient",
            {
                bodyLimit: 1024,
                config: { setupCredentialRecipient: true },
                onRequest: async (request) => requireRecoveryTransport(request),
            },
            async (request) => {
                const owner = accessToken(request);
                if (!(await options.service.available()))
                    throw new RecoveryServiceError("unavailable");

                // Scope the one-use recipient to this browser's recovery capability
                const recipient = await options.recipients.issue(
                    owner,
                    "recovery-start",
                    options.signal(request),
                );
                if (!recipient) throw new SetupError("rate_limited", 429);

                return recipient;
            },
        );

        scope.post(
            "/begin",
            {
                bodyLimit: 4096,
                onRequest: async (request) => requireRecoveryTransport(request),
            },
            async (request, reply) => {
                // Authenticate the envelope against this browser before parsing recovery credentials
                const sealed = credentialEnvelope.safeParse(request.body);
                if (!sealed.success)
                    throw new RecoveryServiceError("invalid_input");
                const owner = accessToken(request);
                const opened = await options.recipients.open(
                    owner,
                    "recovery-start",
                    sealed.data,
                );
                if (opened.status === "expired")
                    throw new RecoveryServiceError(
                        "recovery_recipient_expired",
                    );

                // Validate the opened request and recheck availability before admission
                const input = recoveryInputSchema.safeParse(
                    opened.status === "opened" ? opened.value : null,
                );
                if (!input.success)
                    throw new RecoveryServiceError("invalid_input");
                if (!(await options.service.available()))
                    throw new RecoveryServiceError("unavailable");
                const result = await options.service.begin(
                    input.data,
                    owner,
                    options.signal(request),
                );

                return reply.code(202).send(recoveryStatusSchema.parse(result));
            },
        );

        scope.get(
            "/status",
            { config: { maintenanceRead: true, setupRecoveryAccess: true } },
            async (request, reply) => {
                const token = readSetupCookie(request, RECOVERY_COOKIE_NAME);
                if (!validToken(token)) return { operation: null };
                const result = await options.service.status(
                    token,
                    options.signal(request),
                );

                // Refresh the capability so polling can continue throughout recovery
                reply.header(
                    "Set-Cookie",
                    recoveryCookie(request, options.origin(request)),
                );

                return {
                    operation:
                        result === null
                            ? null
                            : recoveryStatusSchema.parse(result),
                };
            },
        );

        scope.post(
            "/cancel",
            {
                bodyLimit: 1024,
                config: {
                    setupRecoveryAccess: true,
                    setupRecoveryControl: true,
                    maintenanceRecoveryControl: true,
                },
            },
            async (request) => {
                return recoveryStatusSchema.parse(
                    await options.service.cancel(
                        accessToken(request),
                        options.signal(request),
                    ),
                );
            },
        );

        scope.put(
            "/upload",
            {
                bodyLimit: MAX_RECOVERY_UPLOAD_BYTES,
                config: { setupRecoveryAccess: true, recoveryUpload: true },
                onRequest: async (request) => {
                    // Admit the body only for the current owner's pending archive
                    requireRecoveryTransport(request);
                    const token = accessToken(request);
                    const operation = await options.service.status(
                        token,
                        options.signal(request),
                    );
                    if (!operation)
                        throw new RecoveryServiceError("access_denied");
                    const status = recoveryStatusSchema.parse(operation);
                    if (
                        status.source !== "upload" ||
                        status.phase !== "awaiting_upload"
                    )
                        throw new RecoveryServiceError("busy");
                    if (status.totalBytes === undefined)
                        throw new RecoveryServiceError("invalid_input");

                    // Reject inconsistent headers before extending the body deadline
                    const length = request.headers["content-length"];
                    if (
                        length !== undefined &&
                        (!/^\d+$/.test(length) ||
                            Number(length) !== status.totalBytes)
                    )
                        throw new RecoveryServiceError("invalid_input");
                    if (
                        request.headers["content-type"] !==
                        RECOVERY_UPLOAD_MEDIA_TYPE
                    )
                        throw new RecoveryServiceError("invalid_input");
                    uploads.set(request, { token, size: status.totalBytes });
                    extendRecoveryBodyDeadline(
                        request,
                        options.uploadTimeoutMs,
                    );
                },
            },
            async (request, reply) => {
                const upload = uploads.get(request);
                if (!upload || !(request.body instanceof Readable))
                    throw new RecoveryServiceError("invalid_input");

                // Enforce the admitted size even when Content-Length is absent
                const source = request.body;
                const signal = options.signal(request);
                let size = 0;
                const bounded = new Transform({
                    transform(chunk: Buffer, _encoding, callback) {
                        size += chunk.length;
                        callback(
                            size > upload.size
                                ? new RecoveryServiceError("too_large")
                                : null,
                            chunk,
                        );
                    },
                    flush(callback) {
                        callback(
                            size !== upload.size
                                ? new RecoveryServiceError("invalid_input")
                                : null,
                        );
                    },
                });
                const abort = (): void => {
                    bounded.destroy(new RecoveryServiceError("cancelled"));
                };

                // Retain a listener in case the consumer exits before the stream settles
                bounded.on("error", () => {});
                source.on("error", abort);
                signal.addEventListener("abort", abort, { once: true });
                source.pipe(bounded);

                try {
                    const result = await options.service.upload(
                        upload.token,
                        bounded,
                        signal,
                    );
                    signal.throwIfAborted();
                    if (!bounded.readableEnded || size !== upload.size)
                        throw new RecoveryServiceError("invalid_input");

                    return reply
                        .code(202)
                        .send(recoveryStatusSchema.parse(result));
                } finally {
                    // Release stream listeners and close the connection if upload bytes remain
                    source.unpipe(bounded);
                    source.off("error", abort);
                    signal.removeEventListener("abort", abort);
                    bounded.destroy();
                    if (!request.raw.complete) {
                        reply.header("Connection", "close");
                        reply.raw.once("finish", () => request.raw.destroy());
                    }
                }
            },
        );
    };

const validToken = (value: unknown): value is string =>
    typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

/** Reads the browser capability independently of the expiring setup proof. */
const accessToken = (request: FastifyRequest): string => {
    const token = readSetupCookie(request, RECOVERY_COOKIE_NAME);
    if (!validToken(token)) throw new RecoveryServiceError("access_denied");

    return token;
};

/** Requires private transport in addition to the parent setup origin check. */
const requireRecoveryTransport = (request: FastifyRequest): void => {
    const origin = request.headers.origin;
    if (typeof origin !== "string" || !isSecureRecoveryOrigin(origin))
        throw new RecoveryServiceError("insecure_recovery_transport");
};
