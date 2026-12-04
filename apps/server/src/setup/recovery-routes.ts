import { randomBytes, randomUUID } from "node:crypto";
import { Readable, Transform } from "node:stream";

import {
    isSecureRecoveryOrigin,
    MAX_RECOVERY_UPLOAD_BYTES,
    recoveryInputSchema,
    recoveryStatusSchema,
} from "@repo/setup/recovery";
import {
    createRecoveryStartRecipient,
    recoveryStartEnvelope,
} from "@repo/shared/recovery-key-transport.ts";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";

import { extendRecoveryBodyDeadline } from "../lib/body-deadline.js";
import {
    type RecoveryService,
    RecoveryServiceError,
} from "../services/recovery/service-contract.js";
import { SetupError } from "./errors.js";
import { readSetupCookie } from "./security.js";

const cookieName = "stashRecovery";
const recipientLifetimeMs = 60_000;
const maxPendingRecipients = 64;
const validToken = (value: unknown): value is string =>
    typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

/** Issue before admission so a lost admission response can still be polled. */
export const recoveryCookie = (
    request: FastifyRequest,
    origin: string,
): string => {
    const saved = readSetupCookie(request, cookieName);
    const token = validToken(saved) ? saved : randomBytes(32).toString("hex");
    return `${cookieName}=${token}; Path=/_core/setup; HttpOnly; SameSite=Strict; Max-Age=7200${origin.startsWith("https://") ? "; Secure" : ""}`;
};

/** Read the browser's opaque capability without coupling it to expiring setup CSRF. */
const accessToken = (request: FastifyRequest): string => {
    const token = readSetupCookie(request, cookieName);
    if (!validToken(token)) throw new RecoveryServiceError("access_denied");
    return token;
};

/** Setup's origin check runs first; recovery also requires a private transport. */
const requireRecoveryTransport = (request: FastifyRequest): void => {
    const origin = request.headers.origin;
    if (typeof origin !== "string" || !isSecureRecoveryOrigin(origin))
        throw new RecoveryServiceError("insecure_recovery_transport");
};

interface Options {
    service: RecoveryService;
    signal(request: FastifyRequest): AbortSignal;
    origin(request: FastifyRequest): string;
    clock(): number;
    uploadTimeoutMs: number;
}

/** Streaming first-run recovery adapter; the injected service owns all real work. */
export const recoveryRoutes =
    (options: Options): FastifyPluginAsync =>
    async (scope) => {
        const recipients = new Map<
            string,
            {
                owner: string;
                expiresAt: number;
                timer: ReturnType<typeof setTimeout>;
                key: ReturnType<typeof createRecoveryStartRecipient>;
            }
        >();

        /** Discard the private key on expiry, consumption or shutdown. */
        const discardRecipient = (id: string): void => {
            clearTimeout(recipients.get(id)?.timer);
            recipients.delete(id);
        };
        scope.addHook("onClose", async () => {
            for (const id of recipients.keys()) discardRecipient(id);
        });

        const uploads = new WeakMap<
            FastifyRequest,
            { token: string; size: number }
        >();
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
        scope.addContentTypeParser(
            "application/octet-stream",
            (_request, payload, done) => done(null, payload),
        );
        scope.post(
            "/recipient",
            {
                bodyLimit: 1024,
                config: { setupRecoveryRecipient: true },
                onRequest: async (request) => requireRecoveryTransport(request),
            },
            async (request) => {
                const owner = accessToken(request);
                if (!(await options.service.available()))
                    throw new RecoveryServiceError("unavailable");
                if (recipients.size >= maxPendingRecipients)
                    throw new SetupError("rate_limited", 429);

                const id = randomUUID();
                const key = createRecoveryStartRecipient(id);
                const timer = setTimeout(
                    () => discardRecipient(id),
                    recipientLifetimeMs,
                ).unref();
                recipients.set(id, {
                    owner,
                    expiresAt: options.clock() + recipientLifetimeMs,
                    timer,
                    key,
                });
                try {
                    const { recipient } = await key;
                    options.signal(request);
                    return recipient;
                } catch (error) {
                    discardRecipient(id);
                    throw error;
                }
            },
        );
        scope.post(
            "/begin",
            {
                bodyLimit: 4096,
                onRequest: async (request) => requireRecoveryTransport(request),
            },
            async (request, reply) => {
                const sealed = recoveryStartEnvelope.safeParse(request.body);
                if (!sealed.success)
                    throw new RecoveryServiceError("invalid_input");
                const owner = accessToken(request);
                const id = sealed.data.recipientId;
                const entry = recipients.get(id);
                if (!entry || entry.owner !== owner)
                    throw new RecoveryServiceError(
                        "recovery_recipient_expired",
                    );

                // Consume before awaiting decryption so concurrent requests cannot reuse the key.
                discardRecipient(id);
                if (entry.expiresAt <= options.clock())
                    throw new RecoveryServiceError(
                        "recovery_recipient_expired",
                    );
                const { open } = await entry.key;
                const input = recoveryInputSchema.safeParse(
                    await open(sealed.data).catch(() => null),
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
                const token = readSetupCookie(request, cookieName);
                if (!validToken(token)) return { operation: null };
                const result = await options.service.status(
                    token,
                    options.signal(request),
                );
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
                    const length = request.headers["content-length"];
                    if (
                        length !== undefined &&
                        (!/^\d+$/.test(length) ||
                            Number(length) !== status.totalBytes)
                    )
                        throw new RecoveryServiceError("invalid_input");
                    if (
                        request.headers["content-type"] !==
                        "application/octet-stream"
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
                // The consumer sees stream failures; retain a listener if it exits before the stream settles.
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
