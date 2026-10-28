import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { resolveAuthOrigin } from "@repo/auth/origin";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";

import { SetupError } from "./errors.js";
import { setupRequest } from "./request.js";
import type { createSetupService } from "./service.js";

interface Options {
    service: ReturnType<typeof createSetupService>;
    secret?: () => string | undefined;
    origin?: string;
    clock?: () => number;
    requestTimeoutMs?: number;
}
const cookieName = "stashSetup";
const lifetime = 30 * 60_000;

/** Anonymous first-run endpoints are same-origin, signed-CSRF protected and globally bounded. */
export function setupRoutes(options: Options): FastifyPluginAsync {
    return async (scope) => {
        const clock = options.clock ?? Date.now;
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
        function origin(request: FastifyRequest) {
            return resolveAuthOrigin(
                options.origin ?? "",
                `${request.protocol}://${request.host}`,
                request.host,
            );
        }
        function signature(value: string, request: FastifyRequest) {
            const secret = (
                options.secret ?? (() => process.env.AUTH_SECRET)
            )();
            if (!secret || secret.length < 32)
                throw new SetupError("unavailable", 503);

            return createHmac("sha256", secret)
                .update(`stash:setup:${origin(request)}:${value}`)
                .digest("hex");
        }
        function validToken(
            token: unknown,
            request: FastifyRequest,
        ): token is string {
            if (
                typeof token !== "string" ||
                !/^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)
            )
                return false;
            const [issued, nonce, supplied] = token.split(".");
            if (
                Number(issued) > clock() ||
                clock() - Number(issued) >= lifetime
            )
                return false;

            return timingSafeEqual(
                Buffer.from(signature(`${issued}.${nonce}`, request)),
                Buffer.from(supplied),
            );
        }
        function cookie(request: FastifyRequest) {
            const values = (request.headers.cookie ?? "")
                .split(";")
                .map((part) => part.trim())
                .filter((part) => part.startsWith(`${cookieName}=`));

            return values.length === 1
                ? values[0].slice(cookieName.length + 1)
                : undefined;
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
                    options.requestTimeoutMs ??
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
            const submitted = request.headers["x-stash-setup-token"];
            const saved = cookie(request);
            if (
                request.headers.origin !== origin(request) ||
                !validToken(submitted, request) ||
                saved !== submitted
            )
                throw new SetupError("csrf_invalid", 403);
            if (now - windowStart >= 60_000) {
                windowStart = now;
                writes = 0;
            }
            if (++writes > 10) throw new SetupError("rate_limited", 429);
            if (!(await options.service.available()))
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
            let token = cookie(request);
            if (!validToken(token, request)) {
                const value = `${clock()}.${randomBytes(32).toString("hex")}`;
                token = `${value}.${signature(value, request)}`;
            }
            reply.header(
                "Set-Cookie",
                `${cookieName}=${token}; Path=/_core/setup; HttpOnly; SameSite=Strict; Max-Age=1800${origin(request).startsWith("https://") ? "; Secure" : ""}`,
            );

            return { ...status, csrfToken: token };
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
            "/provision",
            { bodyLimit: 49_152 },
            async (request, reply) => {
                const result = await options.service.provision(
                    request.body,
                    signal(request),
                );
                reply.header(
                    "Set-Cookie",
                    `${cookieName}=; Path=/_core/setup; HttpOnly; SameSite=Strict; Max-Age=0${origin(request).startsWith("https://") ? "; Secure" : ""}`,
                );

                return reply.code(201).send(result);
            },
        );
    };
}
