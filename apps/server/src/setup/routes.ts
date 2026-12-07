import { isSecureRecoveryOrigin } from "@repo/setup/recovery";
import {
    type SetupCredentialOperation,
    setupCredentialBodyLimit,
    setupCredentialEnvelope,
    setupCredentialPlaintextLimit,
    setupCredentialRequest,
} from "@repo/shared/recovery-key-transport.ts";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { credentialRecipients } from "../lib/credential-recipients.js";
import type { RecoveryService } from "../services/recovery/service-contract.js";
import { SetupError } from "./errors.js";
import { recoveryCookie, recoveryRoutes } from "./recovery-routes.js";
import { setupRequest } from "./request.js";
import { createSetupSecurity } from "./security.js";
import type { createSetupService } from "./service.js";

declare module "fastify" {
    interface FastifyContextConfig {
        setupRecoveryAccess?: boolean;
        setupRecoveryControl?: boolean;
        setupCredentialRecipient?: boolean;
        recoveryUpload?: boolean;
    }
}

const RATE_WINDOW_MS = 60_000;
const RETRY_AFTER_SECONDS = "60";
const MAX_WINDOW_REQUESTS = 300;
const MAX_WINDOW_PEERS = 1024;
const MAX_PEER_REQUESTS = 60;
const MAX_WINDOW_WRITES = 10;

const STATUS_TIMEOUT_MS = 10_000;
const PROVISION_TIMEOUT_MS = 60_000;
const WRITE_TIMEOUT_MS = 20_000;
const RECOVERY_UPLOAD_TIMEOUT_MS = 2 * 60 * 60_000;

const REDBARK_INPUT_SCHEMA = z.strictObject({ apiKey: z.string().max(8192) });

const PROVISION_MODE_SCHEMA = z.object({
    servicesMode: z.enum(["manual", "stash-pro"]),
    stashProProductKey: z.unknown().optional(),
});

interface Options {
    service: ReturnType<typeof createSetupService>;
    secret?: () => string | undefined;
    origin?: string;
    clock?: () => number;
    requestTimeoutMs?: number;
    recovery?: RecoveryService;
    uploadTimeoutMs?: number;
}

/**
 * Registers rate-limited anonymous setup endpoints with signed CSRF protection.
 *
 * @param options - The setup service, security and timeout options, and optional recovery service.
 *
 * @returns The plugin that owns the setup request lifecycle.
 */
export const setupRoutes =
    (options: Options): FastifyPluginAsync =>
    async (scope) => {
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

        /** Returns the admitted request's signal and rejects work after cancellation. */
        const signal = (request: FastifyRequest): AbortSignal => {
            const lifetime = lifetimes.get(request);
            if (!lifetime) throw new SetupError("unavailable", 503);
            lifetime.signal.throwIfAborted();

            return lifetime.signal;
        };

        /** Open a setup body before it can reach validation, database writes or providers. */
        const readCredentials = async (
            request: FastifyRequest,
            operation: SetupCredentialOperation,
        ): Promise<unknown> => {
            const body: unknown = request.body;
            if (!isSecureRecoveryOrigin(security.origin(request))) {
                // Manual setup remains available to instances initially opened over LAN HTTP.
                const bytes = Buffer.byteLength(JSON.stringify(body) ?? "");
                if (bytes > setupCredentialPlaintextLimit[operation])
                    throw new SetupError("invalid_input", 413);

                return body;
            }

            // Bind the one-use recipient to this setup proof and operation
            const envelope = setupCredentialEnvelope[operation].safeParse(body);
            if (!envelope.success) throw new SetupError("invalid_input");
            const opened = await recipients.open(
                security.requireCsrf(request),
                `setup-${operation}`,
                envelope.data,
            );
            if (opened.status === "expired")
                throw new SetupError("credential_recipient_expired", 409);
            if (opened.status !== "opened")
                throw new SetupError("invalid_input");

            return opened.value;
        };

        // Translate framework body errors to the setup contract without exposing request details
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
            if (setup.status === 429)
                reply.header("Retry-After", RETRY_AFTER_SECONDS);

            return reply
                .code(setup.status)
                .send({ code: setup.code, error: setup.message });
        });

        scope.addHook("onRequest", async (request, reply) => {
            // Size the request lifetime for status, ordinary writes, provisioning or upload
            lifetimes.set(
                request,
                setupRequest(
                    request,
                    reply,
                    (request.routeOptions.config.recoveryUpload
                        ? (options.uploadTimeoutMs ??
                          RECOVERY_UPLOAD_TIMEOUT_MS)
                        : options.requestTimeoutMs) ??
                        (request.method === "GET"
                            ? STATUS_TIMEOUT_MS
                            : request.routeOptions.url?.endsWith("/provision")
                              ? PROVISION_TIMEOUT_MS
                              : WRITE_TIMEOUT_MS),
                ),
            );
            reply
                .header("Cache-Control", "private, no-store")
                .header("Vary", "Cookie")
                .header("X-Content-Type-Options", "nosniff");
            if (request.headers["sec-fetch-site"] === "cross-site")
                throw new SetupError("csrf_invalid", 403);

            // Bound total traffic and keep the per-peer window table at a fixed capacity
            const now = clock();
            if (now - windowStart >= RATE_WINDOW_MS) {
                windowStart = now;
                writes = 0;
                requests = 0;
            }
            if (++requests > MAX_WINDOW_REQUESTS)
                throw new SetupError("rate_limited", 429);
            for (const [peer, value] of peers)
                if (now - value.start >= RATE_WINDOW_MS) peers.delete(peer);
            const peer = peers.get(request.ip) ?? { start: now, requests: 0 };
            if (
                (!peers.has(request.ip) && peers.size >= MAX_WINDOW_PEERS) ||
                ++peer.requests > MAX_PEER_REQUESTS
            )
                throw new SetupError("rate_limited", 429);
            peers.set(request.ip, peer);

            // In-progress recovery uses a separate capability after the setup proof expires
            if (request.method === "GET") return;
            if (request.routeOptions.config.setupRecoveryAccess)
                security.requireOrigin(request);
            else security.requireCsrf(request);
            if (now - windowStart >= RATE_WINDOW_MS) {
                windowStart = now;
                writes = 0;
            }

            // Recipient issuance has ordinary request limits and its own short-lived capacity
            if (
                !request.routeOptions.config.setupCredentialRecipient &&
                ++writes > MAX_WINDOW_WRITES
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

            // Issue setup and recovery cookies only while admission remains available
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

        scope.post(
            "/redbark",
            { bodyLimit: setupCredentialBodyLimit("redbark") },
            async (request) => {
                const parsed = REDBARK_INPUT_SCHEMA.safeParse(
                    await readCredentials(request, "redbark"),
                );
                if (!parsed.success) throw new SetupError("invalid_input");

                return options.service.validateRedbark(
                    parsed.data.apiKey,
                    signal(request),
                );
            },
        );

        scope.post(
            "/credentials/recipient",
            { bodyLimit: 1024, config: { setupCredentialRecipient: true } },
            async (request) => {
                if (!isSecureRecoveryOrigin(security.origin(request)))
                    throw new SetupError("insecure_setup_transport");
                const input = setupCredentialRequest.safeParse(request.body);
                if (!input.success) throw new SetupError("invalid_input");
                const owner = security.requireCsrf(request);
                const recipient = await recipients.issue(
                    owner,
                    `setup-${input.data.operation}`,
                    signal(request),
                );
                if (!recipient) throw new SetupError("rate_limited", 429);
                return recipient;
            },
        );

        scope.post(
            "/provision",
            { bodyLimit: setupCredentialBodyLimit("provision") },
            async (request, reply) => {
                const input = await readCredentials(request, "provision");
                const submitted = PROVISION_MODE_SCHEMA.safeParse(input);
                if (!submitted.success) throw new SetupError("invalid_input");

                // Require secure transport for Pro and reject misplaced product keys
                if (
                    submitted.data.servicesMode === "stash-pro" &&
                    !isSecureRecoveryOrigin(security.origin(request))
                )
                    throw new SetupError("insecure_pro_activation_transport");
                if (
                    submitted.data.servicesMode === "manual" &&
                    submitted.data.stashProProductKey !== undefined &&
                    submitted.data.stashProProductKey !== ""
                )
                    throw new SetupError("invalid_input");

                // Clear the setup proof after the administrator has been created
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
                    uploadTimeoutMs:
                        options.uploadTimeoutMs ?? RECOVERY_UPLOAD_TIMEOUT_MS,
                }),
                { prefix: "/recovery" },
            );
    };
