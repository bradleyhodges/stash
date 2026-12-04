import { licenseKeySchema } from "@repo/setup/license";
import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import { credentialEnvelope } from "@repo/shared/recovery-key-transport.ts";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";

import { credentialRecipients } from "../lib/credential-recipients.js";
import type { RecoveryService } from "../services/recovery/service-contract.js";
import { SetupError } from "./errors.js";
import { recoveryCookie, recoveryRoutes } from "./recovery-routes.js";
import { setupRequest } from "./request.js";
import { createSetupSecurity } from "./security.js";
import type { createSetupService } from "./service.js";

interface Options {
    service: ReturnType<typeof createSetupService>;
    secret?: () => string | undefined;
    origin?: string;
    clock?: () => number;
    requestTimeoutMs?: number;
    recovery?: RecoveryService;
    uploadTimeoutMs?: number;
}

declare module "fastify" {
    interface FastifyContextConfig {
        setupRecoveryAccess?: boolean;
        setupRecoveryControl?: boolean;
        setupCredentialRecipient?: boolean;
        recoveryUpload?: boolean;
    }
}

/** Anonymous first-run endpoints are same-origin, signed-CSRF protected and globally bounded. */
export function setupRoutes(options: Options): FastifyPluginAsync {
    return async (scope) => {
        const clock = options.clock ?? Date.now;
        const security = createSetupSecurity(options);
        const recipients = credentialRecipients(scope, clock);
        let windowStart = clock(),
            writes = 0,
            requests = 0;
        const peers = new Map<string, { start: number; requests: number }>();
        const lifetimes = new WeakMap<
            FastifyRequest,
            ReturnType<typeof setupRequest>
        >();
        function signal(request: FastifyRequest) {
            const lifetime = lifetimes.get(request);
            if (!lifetime) throw new SetupError("unavailable", 503);
            lifetime.signal.throwIfAborted();

            return lifetime.signal;
        }
        scope.setErrorHandler((error, _request, reply) => {
            const clientStatus =
                typeof error === "object" &&
                error !== null &&
                "statusCode" in error &&
                [400, 413, 415].includes(Number(error.statusCode))
                    ? Number(error.statusCode)
                    : null;
            const setup =
                error instanceof SetupError
                    ? error
                    : clientStatus
                      ? new SetupError("invalid_input", clientStatus)
                      : new SetupError("unavailable", 503);
            if (setup.status === 429) reply.header("Retry-After", "60");

            return reply
                .code(setup.status)
                .send({ code: setup.code, error: setup.message });
        });
        scope.addHook("onRequest", async (request, reply) => {
            lifetimes.set(
                request,
                setupRequest(
                    request,
                    reply,
                    (request.routeOptions.config.recoveryUpload
                        ? (options.uploadTimeoutMs ?? 2 * 60 * 60_000)
                        : options.requestTimeoutMs) ??
                        (request.method === "GET"
                            ? 10_000
                            : request.routeOptions.url?.endsWith("/provision")
                              ? 60_000
                              : 20_000),
                ),
            );
            reply
                .header("Cache-Control", "private, no-store")
                .header("Vary", "Cookie")
                .header("X-Content-Type-Options", "nosniff");
            if (request.headers["sec-fetch-site"] === "cross-site")
                throw new SetupError("csrf_invalid", 403);
            const now = clock();
            if (now - windowStart >= 60_000) {
                windowStart = now;
                writes = 0;
                requests = 0;
            }
            if (++requests > 300) throw new SetupError("rate_limited", 429);
            for (const [peer, value] of peers)
                if (now - value.start >= 60_000) peers.delete(peer);
            const peer = peers.get(request.ip) ?? { start: now, requests: 0 };
            if (
                (!peers.has(request.ip) && peers.size >= 1024) ||
                ++peer.requests > 60
            )
                throw new SetupError("rate_limited", 429);
            peers.set(request.ip, peer);
            if (request.method === "GET") return;
            if (request.routeOptions.config.setupRecoveryAccess)
                security.requireOrigin(request);
            else security.requireCsrf(request);
            if (now - windowStart >= 60_000) {
                windowStart = now;
                writes = 0;
            }
            // Recipient issuance has the normal request limits and its own short-lived capacity.
            if (
                !request.routeOptions.config.setupCredentialRecipient &&
                ++writes > 10
            )
                throw new SetupError("rate_limited", 429);
            if (
                !request.routeOptions.config.setupRecoveryControl &&
                !(await options.service.available())
            )
                throw new SetupError("configured", 409);
            signal(request);
        });
        scope.addHook("onResponse", async (request) => {
            lifetimes.get(request)?.cleanup();
        });
        scope.get("/status", {}, async (request, reply) => {
            const status = await options.service.status();
            signal(request);
            if (status.configured) return status;
            const token = security.token(request);
            const recoveryAvailable =
                !!options.recovery && (await options.recovery.available());
            const cookies = [security.cookie(request, token)];
            if (recoveryAvailable)
                cookies.push(recoveryCookie(request, security.origin(request)));
            reply.header(
                "Set-Cookie",
                cookies.length === 1 ? cookies[0] : cookies,
            );

            return { ...status, csrfToken: token, recoveryAvailable };
        });
        scope.post("/redbark", { bodyLimit: 16_384 }, async (request) => {
            const parsed = z
                .strictObject({ apiKey: z.string().max(8192) })
                .safeParse(request.body);
            if (!parsed.success) throw new SetupError("invalid_input");

            return options.service.validateRedbark(
                parsed.data.apiKey,
                signal(request),
            );
        });
        scope.post(
            "/provision/recipient",
            { bodyLimit: 1024, config: { setupCredentialRecipient: true } },
            async (request) => {
                if (!isSecureRecoveryOrigin(security.origin(request)))
                    throw new SetupError("insecure_pro_activation_transport");
                const owner = security.requireCsrf(request);
                const recipient = await recipients.issue(
                    owner,
                    "setup-pro",
                    signal(request),
                );
                if (!recipient) throw new SetupError("rate_limited", 429);
                return recipient;
            },
        );
        scope.post(
            "/provision",
            { bodyLimit: 49_152 },
            async (request, reply) => {
                const submitted = z
                    .looseObject({
                        servicesMode: z.enum(["manual", "stash-pro"]),
                        stashProProductKey: z.unknown().optional(),
                    })
                    .safeParse(request.body);
                if (!submitted.success) throw new SetupError("invalid_input");

                // Unseal only the product key, then let provisioning validate the complete input.
                const input = submitted.data;
                if (input.servicesMode === "stash-pro") {
                    if (!isSecureRecoveryOrigin(security.origin(request)))
                        throw new SetupError(
                            "insecure_pro_activation_transport",
                        );
                    const sealed = credentialEnvelope.safeParse(
                        input.stashProProductKey,
                    );
                    if (!sealed.success) throw new SetupError("invalid_input");
                    const owner = security.requireCsrf(request);
                    const opened = await recipients.open(
                        owner,
                        "setup-pro",
                        sealed.data,
                    );
                    if (opened.status === "expired")
                        throw new SetupError(
                            "credential_recipient_expired",
                            409,
                        );
                    const key = licenseKeySchema.safeParse(
                        opened.status === "opened" ? opened.value : null,
                    );
                    if (!key.success) throw new SetupError("invalid_input");
                    input.stashProProductKey = key.data;
                } else if (
                    input.stashProProductKey !== undefined &&
                    input.stashProProductKey !== ""
                ) {
                    throw new SetupError("invalid_input");
                }
                const result = await options.service.provision(
                    input,
                    signal(request),
                );
                reply.header("Set-Cookie", security.cookie(request));

                return reply.code(201).send(result);
            },
        );
        if (options.recovery)
            await scope.register(
                recoveryRoutes({
                    service: options.recovery,
                    signal,
                    origin: security.origin,
                    recipients,
                    uploadTimeoutMs: options.uploadTimeoutMs ?? 2 * 60 * 60_000,
                }),
                { prefix: "/recovery" },
            );
    };
}
