import type { ServiceAction } from "@repo/database/administration";
import { JobAccessError } from "@repo/database/jobs/types";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import {
    createRecoveryKeySender,
    credentialEnvelope,
    recoveryKeyExportRequest,
} from "@repo/shared/recovery-key-transport.ts";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { credentialRecipients } from "../lib/credential-recipients.js";
import { reportCoreRequestFailure } from "../logging.js";
import { backupId, settingsPatchSchema } from "./backups/contracts.js";
import { BackupError } from "./backups/errors.js";
import type { createBackupService } from "./backups/service.js";
import { productKeySchema } from "./pro/contracts.js";
import { ProError, type ProErrorCode } from "./pro/errors.js";
import type { createProService } from "./pro/service.js";

const SERVICE_BODY_LIMIT_BYTES = 4_096;
const RECIPIENT_BODY_LIMIT_BYTES = 1_024;
const READ_HANDLER_TIMEOUT_MS = 15_000;
const SERVICE_HANDLER_TIMEOUT_MS = 30_000;
const OPERATION_TIMEOUT_MS = 25_000;
const RECIPIENT_RETRY_MS = 60_000;
const CSRF_HEADER = "x-portal-csrf-token";

const PRO_HTTP_STATUS = new Map<ProErrorCode, number>([
    ["invalid_request", 400],
    ["insecure_pro_activation_transport", 400],
    ["activation_conflict", 409],
    ["activation_pending", 409],
    ["credential_recipient_expired", 409],
    ["busy", 409],
    ["not_activated", 409],
    ["rate_limited", 429],
    ["retry_deferred", 429],
    ["invalid_license", 422],
    ["license_revoked", 422],
]);

const settingsInput = z.strictObject({
    revision: z.number().int().positive(),
    changes: settingsPatchSchema,
});

const activationInput = z.strictObject({
    productKey: productKeySchema,
    replacePending: z.boolean().optional(),
});

const downloadInput = z.strictObject({ id: backupId });

interface ServiceRoutesOptions {
    backups: Pick<
        ReturnType<typeof createBackupService>,
        "settings" | "list" | "updateSettings" | "recoveryKey" | "download"
    >;
    pro: Pick<
        ReturnType<typeof createProService>,
        "getStatus" | "activate" | "refreshEntitlement"
    >;
    actor(request: FastifyRequest): string;
    authorizeAction(actor: string, action: ServiceAction): Promise<void>;
}

/**
 * Registers backup and Pro routes inside the signed-session administrator boundary.
 *
 * @param options - The service adapters and live action authorization checks.
 *
 * @returns The Fastify plugin for administrator instance services.
 */
export const serviceRoutes = (
    options: ServiceRoutesOptions,
): FastifyPluginAsync => {
    return async (app) => {
        const recipients = credentialRecipients(app);
        app.get(
            "/backups",
            {
                config: { maintenanceRead: true },
                handlerTimeout: READ_HANDLER_TIMEOUT_MS,
            },
            async (_request, reply) => {
                try {
                    const [settings, backups] = await Promise.all([
                        options.backups.settings(),
                        options.backups.list(),
                    ]);

                    return { settings, backups };
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.patch(
            "/backups/settings",
            {
                bodyLimit: SERVICE_BODY_LIMIT_BYTES,
                handlerTimeout: SERVICE_HANDLER_TIMEOUT_MS,
            },
            async (request, reply) => {
                try {
                    const parsed = settingsInput.safeParse(request.body);
                    if (!parsed.success)
                        throw new JobAccessError("Check backup settings");

                    // Confirm live authorization and entitlement before persisting changes
                    await options.authorizeAction(
                        options.actor(request),
                        "backup_settings",
                    );
                    if (
                        parsed.data.changes.remote === true &&
                        !(await options.pro.getStatus()).features.some(
                            (feature) => feature === "remote_backups",
                        )
                    )
                        throw new JobAccessError(
                            "Activate Stash Pro before enabling remote backups",
                            409,
                        );

                    return await requestOperation(request, reply, (signal) =>
                        options.backups.updateSettings(
                            parsed.data.revision,
                            parsed.data.changes,
                            signal,
                        ),
                    );
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/backups/recovery-key",
            {
                bodyLimit: SERVICE_BODY_LIMIT_BYTES,
                handlerTimeout: SERVICE_HANDLER_TIMEOUT_MS,
                onRequest: markPrivate,
            },
            async (request, reply) => {
                try {
                    const origin = request.headers.origin;
                    if (
                        typeof origin !== "string" ||
                        !isSecureRecoveryOrigin(origin)
                    )
                        throw new BackupError("insecure_recovery_transport");

                    // Validate the browser's recipient before asking the service for the recovery key
                    const parsed = recoveryKeyExportRequest.safeParse(
                        request.body,
                    );
                    if (!parsed.success)
                        throw new JobAccessError(
                            "Invalid recovery key request",
                        );

                    await options.authorizeAction(
                        options.actor(request),
                        "backup_recovery_key",
                    );
                    const envelope = await requestOperation(
                        request,
                        reply,
                        async (signal) => {
                            const seal = await createRecoveryKeySender(
                                parsed.data.publicKey,
                            ).catch(() => {
                                throw new JobAccessError(
                                    "Invalid recovery key recipient",
                                );
                            });
                            signal.throwIfAborted();

                            return seal(
                                await options.backups.recoveryKey(signal),
                            );
                        },
                    );

                    return reply.type("application/json").send(envelope);
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.get(
            "/backups/:id/download",
            {
                handlerTimeout: SERVICE_HANDLER_TIMEOUT_MS,
                onRequest: markPrivate,
            },
            async (request, reply) => {
                try {
                    const parsed = downloadInput.safeParse(request.params);
                    if (!parsed.success)
                        throw new JobAccessError("Invalid backup identifier");

                    await options.authorizeAction(
                        options.actor(request),
                        "backup_download",
                    );
                    const download = await options.backups.download(
                        parsed.data.id,
                    );

                    return reply
                        .type("application/octet-stream")
                        .header(
                            "Content-Disposition",
                            `attachment; filename="${download.filename}"`,
                        )
                        .header("Content-Length", download.metadata.size)
                        .send(download.stream);
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.get(
            "/pro",
            {
                config: { maintenanceRead: true },
                handlerTimeout: READ_HANDLER_TIMEOUT_MS,
            },
            async (_request, reply) => {
                try {
                    return await options.pro.getStatus();
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/pro/check",
            {
                bodyLimit: SERVICE_BODY_LIMIT_BYTES,
                handlerTimeout: SERVICE_HANDLER_TIMEOUT_MS,
                onRequest: markPrivate,
            },
            async (request, reply) => {
                try {
                    // Record the administrator action before checking the installed credential
                    await options.authorizeAction(
                        options.actor(request),
                        "pro_check",
                    );

                    return await requestOperation(request, reply, (signal) =>
                        options.pro.refreshEntitlement(signal, {
                            manual: true,
                        }),
                    );
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/pro/activate/recipient",
            {
                bodyLimit: RECIPIENT_BODY_LIMIT_BYTES,
                handlerTimeout: READ_HANDLER_TIMEOUT_MS,
            },
            async (request, reply) => {
                try {
                    const actor = options.actor(request);
                    const owner = activationOwner(request, actor);
                    const recipient = await requestOperation(
                        request,
                        reply,
                        (signal) =>
                            recipients.issue(owner, "pro-activation", signal),
                    );
                    if (!recipient)
                        throw new ProError("rate_limited", RECIPIENT_RETRY_MS);

                    return recipient;
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/pro/activate",
            {
                bodyLimit: SERVICE_BODY_LIMIT_BYTES,
                handlerTimeout: SERVICE_HANDLER_TIMEOUT_MS,
            },
            async (request, reply) => {
                try {
                    const sealed = credentialEnvelope.safeParse(request.body);
                    if (!sealed.success) throw new ProError("invalid_request");

                    const actor = options.actor(request);
                    const owner = activationOwner(request, actor);

                    return await requestOperation(
                        request,
                        reply,
                        async (signal) => {
                            // Consume the recipient scoped to this actor and browser before reading the credential
                            const opened = await recipients.open(
                                owner,
                                "pro-activation",
                                sealed.data,
                            );
                            if (opened.status === "expired")
                                throw new ProError(
                                    "credential_recipient_expired",
                                );

                            const parsed = activationInput.safeParse(
                                opened.status === "opened"
                                    ? opened.value
                                    : null,
                            );
                            if (!parsed.success)
                                throw new ProError("invalid_request");

                            await options.authorizeAction(
                                actor,
                                "pro_activate",
                            );
                            signal.throwIfAborted();
                            return options.pro.activate(
                                parsed.data.productKey,
                                signal,
                                {
                                    replacePending: parsed.data.replacePending,
                                },
                            );
                        },
                    );
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
    };
};

/**
 * Sends fixed public service errors and retains diagnostics for operational failures.
 *
 * @param error - The failure from validation, authorization or service work.
 * @param reply - The reply used to return the public failure.
 *
 * @returns The reply with the appropriate published status and message.
 */
const failure = (error: unknown, reply: FastifyReply): FastifyReply => {
    if (error instanceof JobAccessError || error instanceof BackupError)
        return reply.code(error.status).send({
            error: error.message,
            ...(error instanceof BackupError ? { code: error.code } : {}),
        });

    if (error instanceof ProError) {
        const status = PRO_HTTP_STATUS.get(error.code) ?? 503;
        if (error.retryable)
            reply.header(
                "Retry-After",
                Math.max(1, Math.ceil(error.retryAfterMs / 1000)),
            );

        if (status >= 500 || status === 429)
            reportCoreRequestFailure(
                "instance_service_request",
                error,
                reply.request,
                status,
                {
                    retryable: error.retryable,
                    ...(error.retryable
                        ? { retryAfterMs: error.retryAfterMs }
                        : {}),
                    upstream: error.diagnostics,
                },
            );

        return reply
            .code(status)
            .send({ error: error.message, code: error.code });
    }

    reportCoreRequestFailure(
        "instance_service_request",
        error,
        reply.request,
        503,
    );

    return reply
        .code(503)
        .send({ error: "Instance services are temporarily unavailable" });
};

/**
 * Runs service work until the operation deadline or the client disconnects.
 *
 * @param request - The active service request.
 * @param reply - The reply that tracks connection closure after the body ends.
 * @param operation - The work that cooperates with the combined signal.
 *
 * @returns The work result if it completes in time.
 */
const requestOperation = async <T>(
    request: FastifyRequest,
    reply: FastifyReply,
    operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
    const disconnected = new AbortController();
    const abort = (): void => disconnected.abort();

    request.raw.once("aborted", abort);
    reply.raw.once("close", abort);

    try {
        return await operation(
            AbortSignal.any([
                disconnected.signal,
                AbortSignal.timeout(OPERATION_TIMEOUT_MS),
            ]),
        );
    } finally {
        request.raw.off("aborted", abort);
        reply.raw.off("close", abort);
    }
};

const markPrivate = async (
    _request: FastifyRequest,
    reply: FastifyReply,
): Promise<void> => {
    reply.header("Cache-Control", "private, no-store");
};

/** Binds an activation recipient to the actor and verified browser proof. */
const activationOwner = (request: FastifyRequest, actor: string): string => {
    const origin = request.headers.origin;
    if (typeof origin !== "string" || !isSecureRecoveryOrigin(origin))
        throw new ProError("insecure_pro_activation_transport");

    const csrf = request.headers[CSRF_HEADER];
    if (typeof csrf !== "string") throw new ProError("invalid_request");

    return `${actor}:${csrf}`;
};
