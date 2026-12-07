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
import { ProError } from "./pro/errors.js";
import type { createProService } from "./pro/service.js";

const settingsInput = z.strictObject({
    revision: z.number().int().positive(),
    changes: settingsPatchSchema,
});
const activationInput = z.strictObject({
    productKey: productKeySchema,
    replacePending: z.boolean().optional(),
});
const downloadInput = z.strictObject({ id: backupId });

/** The enclosing administrator hook has already matched this Origin and CSRF proof. */
const activationOwner = (request: FastifyRequest, actor: string): string => {
    const origin = request.headers.origin;
    if (typeof origin !== "string" || !isSecureRecoveryOrigin(origin))
        throw new ProError("insecure_pro_activation_transport");
    const csrf = request.headers["x-portal-csrf-token"];
    if (typeof csrf !== "string") throw new ProError("invalid_request");
    return `${actor}:${csrf}`;
};

interface ServiceRoutesOptions {
    backups: Pick<
        ReturnType<typeof createBackupService>,
        "settings" | "list" | "updateSettings" | "recoveryKey" | "download"
    >;
    pro: Pick<ReturnType<typeof createProService>, "getStatus" | "activate">;
    actor(request: FastifyRequest): string;
    authorizeAction(actor: string, action: ServiceAction): Promise<void>;
}

/** Public service errors remain fixed; operational failures retain their original diagnostics. */
const failure = (error: unknown, reply: FastifyReply) => {
    if (error instanceof JobAccessError || error instanceof BackupError)
        return reply.code(error.status).send({
            error: error.message,
            ...(error instanceof BackupError ? { code: error.code } : {}),
        });
    if (error instanceof ProError) {
        const status = [
            "invalid_request",
            "insecure_pro_activation_transport",
        ].includes(error.code)
            ? 400
            : [
                    "activation_conflict",
                    "activation_pending",
                    "credential_recipient_expired",
                    "busy",
                ].includes(error.code)
              ? 409
              : ["rate_limited", "retry_deferred"].includes(error.code)
                ? 429
                : ["invalid_license", "license_revoked"].includes(error.code)
                  ? 422
                  : 503;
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

async function requestOperation<T>(
    request: FastifyRequest,
    reply: FastifyReply,
    operation: (signal: AbortSignal) => Promise<T>,
) {
    const disconnected = new AbortController();
    const abort = () => disconnected.abort();
    request.raw.once("aborted", abort);
    reply.raw.once("close", abort);
    try {
        return await operation(
            AbortSignal.any([disconnected.signal, AbortSignal.timeout(25_000)]),
        );
    } finally {
        request.raw.off("aborted", abort);
        reply.raw.off("close", abort);
    }
}

/** Mount only inside the signed-session administrator boundary. Backups run as durable jobs. */
export function serviceRoutes(
    options: ServiceRoutesOptions,
): FastifyPluginAsync {
    return async (app) => {
        const recipients = credentialRecipients(app);
        app.get(
            "/backups",
            { config: { maintenanceRead: true }, handlerTimeout: 15_000 },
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
            { bodyLimit: 4096, handlerTimeout: 30_000 },
            async (request, reply) => {
                try {
                    const parsed = settingsInput.safeParse(request.body);
                    if (!parsed.success)
                        throw new JobAccessError("Check backup settings");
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
                bodyLimit: 4096,
                handlerTimeout: 30_000,
                onRequest: async (_request, reply) => {
                    reply.header("Cache-Control", "private, no-store");
                },
            },
            async (request, reply) => {
                try {
                    const origin = request.headers.origin;
                    if (
                        typeof origin !== "string" ||
                        !isSecureRecoveryOrigin(origin)
                    )
                        throw new BackupError("insecure_recovery_transport");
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
                handlerTimeout: 30_000,
                onRequest: async (_request, reply) => {
                    reply.header("Cache-Control", "private, no-store");
                },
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
            { config: { maintenanceRead: true }, handlerTimeout: 15_000 },
            async (_request, reply) => {
                try {
                    return await options.pro.getStatus();
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/pro/activate/recipient",
            { bodyLimit: 1024, handlerTimeout: 15_000 },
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
                    if (!recipient) throw new ProError("rate_limited", 60_000);
                    return recipient;
                } catch (error) {
                    return failure(error, reply);
                }
            },
        );
        app.post(
            "/pro/activate",
            { bodyLimit: 4096, handlerTimeout: 30_000 },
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
}
