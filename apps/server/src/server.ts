import { posix } from "node:path";
import type { Duplex } from "node:stream";
import Fastify, {
    type FastifyPluginAsync,
    type FastifyServerOptions,
    LogController,
    type onRequestHookHandler,
} from "fastify";
import type { RuntimeConfig } from "./config.js";
import { safeDiagnostic } from "./diagnostics.js";
import {
    isCrossSiteCookieWrite,
    requestHost,
    trustProxyFromEnv,
} from "./lib/cors.js";
import { createLifecycle, type RuntimeDependencies } from "./lifecycle.js";
import { createNextProxy } from "./proxy.js";
import { REQUEST_LOG_REDACT } from "./utils/logger.js";

interface ServerOptions {
    config: RuntimeConfig;
    dependencies: RuntimeDependencies;
    logger?: FastifyServerOptions["logger"];
    admin?: { authorize: onRequestHookHandler; routes: FastifyPluginAsync };
    background?: { stop(): void; close(): Promise<void> };
}

/** Match Next's URI normalization without treating decoded filename bytes as URL delimiters. */
function pathname(raw: string): string {
    if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\"))
        throw new Error("Invalid request target");
    const decoded = decodeURIComponent(raw.split("?")[0] ?? "/");
    if (decoded.startsWith("//") || decoded.includes("\\"))
        throw new Error("Invalid request target");
    if (isCore(decoded)) return decoded;
    // Parse while delimiters are still escaped. Only then decode and normalize path
    // segments; a filename containing %23 or %3f must never truncate classification.
    const canonical = decodeURIComponent(
        new URL(raw, "http://core.invalid").pathname,
    );
    return posix.normalize(canonical);
}
const isCore = (path: string) =>
    path === "/_core" || path.startsWith("/_core/");
const isStatic = (path: string) =>
    path.startsWith("/_next/static/") || path === "/favicon.ico";
const unavailable = { error: "Service unavailable", maintenance: true };
const startupHtml =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stash is starting</title><main><h1>Stash is starting</h1><p>Please try again shortly.</p></main></html>';

/** Build an isolated runtime without listening or starting database work on import. */
export async function buildServer({
    config,
    dependencies,
    logger,
    admin,
    background,
}: ServerOptions) {
    const trustProxy = trustProxyFromEnv(config.trustProxy);
    const server = Fastify({
        logger: logger ?? { level: "info", redact: REQUEST_LOG_REDACT },
        logController: new LogController({ disableRequestLogging: true }),
        trustProxy,
        bodyLimit: 1_048_576,
        requestTimeout: config.proxyIdleTimeoutMs,
        connectionTimeout: config.proxyIdleTimeoutMs + 1000,
        forceCloseConnections: "idle",
    });
    const lifecycle = createLifecycle(
        {
            ...dependencies,
            close: async () => {
                await background?.close();
                await dependencies.close();
            },
        },
        config,
        (phase, diagnostic) =>
            server.log.warn(
                { event: "core_dependency_unavailable", phase, ...diagnostic },
                "Core is unavailable",
            ),
    );
    const proxy = createNextProxy(
        config.nextOrigin,
        config.proxyIdleTimeoutMs,
        () =>
            server.log.warn(
                { event: "next_proxy_failed" },
                "Web service unavailable",
            ),
    );

    server.addHook("onRequest", async (request, reply) => {
        let path: string;
        try {
            path = pathname(request.raw.url ?? "/");
        } catch {
            return reply.code(400).send({ error: "Invalid request" });
        }
        if (isCore(path)) {
            reply.header("Cache-Control", "no-store");
            reply.header("X-Content-Type-Options", "nosniff");
            // Unknown reserved routes return JSON even during maintenance and before body parsing.
            if (!request.routeOptions.url || request.routeOptions.url === "/*")
                return reply.code(404).send({ error: "Not found" });
            if (isCrossSiteCookieWrite(request, config.corsOrigins))
                return reply.code(403).send({ error: "Forbidden" });
            if (path === "/_core/health/live" || path === "/_core/health/ready")
                return;
            if (!lifecycle.state.ready)
                return reply
                    .code(503)
                    .header("Retry-After", "10")
                    .send(unavailable);
            return;
        }
        if (
            !lifecycle.state.ready &&
            !(isStatic(path) && ["GET", "HEAD"].includes(request.method))
        ) {
            reply
                .header("Cache-Control", "no-store")
                .header("Retry-After", "10")
                .code(503);
            return ["GET", "HEAD"].includes(request.method) &&
                !path.startsWith("/api/")
                ? reply
                      .type("text/html; charset=utf-8")
                      .header(
                          "Content-Security-Policy",
                          "default-src 'none'; frame-ancestors 'none'",
                      )
                      .send(startupHtml)
                : reply.send(unavailable);
        }
        reply.hijack();
        proxy.forward(request.raw, reply.raw, {
            host: request.host,
            protocol: request.protocol,
            ip: request.ip,
        });
    });
    server.get("/_core/health/live", async () => ({ status: "ok" }));
    server.get("/_core/health/ready", async (_request, reply) =>
        reply
            .code(lifecycle.state.ready ? 200 : 503)
            .send({ status: lifecycle.state.ready ? "ready" : "unavailable" }),
    );
    let setupLookup: Promise<boolean> | undefined;
    server.get("/_core/setup/status", async (_request, reply) => {
        try {
            setupLookup ??= Promise.resolve()
                .then(() => dependencies.hasAdministrator(lifecycle.signal))
                .catch((error: unknown) => {
                    const diagnostic = safeDiagnostic(error);
                    if (diagnostic.category !== "admission_busy")
                        lifecycle.markUnavailable();
                    server.log.warn(
                        { event: "setup_status_failed", ...diagnostic },
                        "Setup status unavailable",
                    );
                    throw error;
                })
                .finally(() => {
                    setupLookup = undefined;
                });
            return { configured: await setupLookup };
        } catch {
            return reply.code(503).send(unavailable);
        }
    });
    server.setNotFoundHandler(async (_request, reply) =>
        reply.code(404).send({ error: "Not found" }),
    );
    server.setErrorHandler((error, request, reply) => {
        const status =
            typeof error === "object" &&
            error !== null &&
            "statusCode" in error &&
            typeof error.statusCode === "number" &&
            error.statusCode >= 400 &&
            error.statusCode < 500
                ? error.statusCode
                : 500;
        request.log.warn(
            { event: "core_request_failed", status },
            "Core request failed",
        );
        return reply.code(status).send({
            error: status < 500 ? "Invalid request" : "Internal server error",
        });
    });
    if (admin)
        await server.register(
            async (scope) => {
                scope.addHook("onRequest", admin.authorize);
                await scope.register(admin.routes);
            },
            { prefix: "/_core/admin" },
        );
    const upgradeSockets = new Set<Duplex>();
    server.server.on("upgrade", (request, socket, head) => {
        // Node transfers error and lifetime ownership before this event, including rejected upgrades.
        upgradeSockets.add(socket);
        socket.on("error", () => socket.destroy());
        socket.once("close", () => upgradeSockets.delete(socket));
        let path: string;
        try {
            path = pathname(request.url ?? "/");
        } catch {
            socket.destroy();
            return;
        }
        if (
            !config.development ||
            !lifecycle.state.ready ||
            isCore(path) ||
            !path.startsWith("/_next/") ||
            request.headers.upgrade?.toLowerCase() !== "websocket"
        ) {
            socket.end(
                "HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n",
                () => socket.destroy(),
            );
            return;
        }
        const host = requestHost(request, trustProxy) ?? "localhost";
        const trusted =
            trustProxy &&
            request.socket.remoteAddress &&
            trustProxy(request.socket.remoteAddress, 0);
        const proto = trusted ? request.headers["x-forwarded-proto"] : "http";
        if (
            isCrossSiteCookieWrite(
                {
                    method: "POST",
                    host,
                    headers: { ...request.headers, cookie: "websocket" },
                },
                config.corsOrigins,
            )
        ) {
            socket.destroy();
            return;
        }
        proxy.upgrade(request, socket, head, {
            host,
            protocol: proto === "https" ? "https" : "http",
            ip: request.socket.remoteAddress ?? "127.0.0.1",
        });
    });
    let shutdownDeadline: ReturnType<typeof setTimeout> | undefined;
    let shutdownStarted = 0;
    server.addHook("preClose", async () => {
        shutdownStarted = Date.now();
        lifecycle.stop();
        background?.stop();
        proxy.drain();
        shutdownDeadline = setTimeout(() => {
            proxy.close();
            for (const socket of upgradeSockets) socket.destroy();
            server.server.closeAllConnections();
        }, config.shutdownTimeoutMs);
        shutdownDeadline.unref();
    });
    server.addHook("onClose", async () => {
        clearTimeout(shutdownDeadline);
        proxy.close();
        for (const socket of upgradeSockets) socket.destroy();
        await lifecycle.close(
            Math.max(
                1,
                config.shutdownTimeoutMs - (Date.now() - shutdownStarted),
            ),
        );
    });
    return { server, lifecycle };
}
