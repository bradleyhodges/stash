import { posix, resolve } from "node:path";
import type { Duplex } from "node:stream";

import { browserDiagnostics } from "@repo/observability/instrumentation";
import Fastify, {
    type FastifyPluginAsync,
    type FastifyRequest,
    type FastifyServerOptions,
    LogController,
    type onRequestHookHandler,
} from "fastify";

import type { RuntimeConfig } from "./config.js";
import { safeDiagnostic } from "./diagnostics.js";
import { startBodyDeadline } from "./lib/body-deadline.js";
import {
    isCrossSiteCookieWrite,
    requestHost,
    trustProxyFromEnv,
} from "./lib/cors.js";
import { createLifecycle, type RuntimeDependencies } from "./lifecycle.js";
import { reportCoreFailure, reportCoreRequestFailure } from "./logging.js";
import {
    createMaintenance,
    MaintenanceError,
    type WebControl,
} from "./maintenance.js";
import { maintenanceStatic } from "./maintenance-static.js";
import { createNextProxy } from "./proxy.js";
import { traceCoreOperation } from "./reporting.js";
import { startupContentSecurityPolicy, startupHtml } from "./startup-page.js";
import { createSupervisorControl } from "./supervisor-control.js";
import { REQUEST_LOG_REDACT } from "./utils/logger.js";

interface ServerOptions {
    config: RuntimeConfig;
    dependencies: RuntimeDependencies;
    logger?: FastifyServerOptions["logger"];
    admin?: { authorize: onRequestHookHandler; routes: FastifyPluginAsync };
    authenticated?: {
        authorize: onRequestHookHandler;
        routes: FastifyPluginAsync;
    };
    setup?: FastifyPluginAsync;
    background?: {
        stop(): void;
        close(): Promise<void>;
        pause?(options: {
            excludeRunId?: string;
            signal: AbortSignal;
        }): Promise<() => void>;
    };
    webControl?: WebControl;
    staticRoots?: { static: string; public: string };
}
declare module "fastify" {
    interface FastifyContextConfig {
        maintenanceRead?: boolean;
        maintenanceRecoveryControl?: boolean;
    }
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
const maintenanceHtml =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Stash maintenance</title><main><h1>Stash is temporarily unavailable</h1><p>Maintenance is in progress. Please try again shortly.</p></main></html>';
function maintenanceRead(request: FastifyRequest, path: string) {
    return (
        (request.method === "POST" &&
            path === "/_core/setup/recovery/cancel" &&
            request.routeOptions.config.maintenanceRecoveryControl === true) ||
        (["GET", "HEAD"].includes(request.method) &&
            (path.startsWith("/_core/health/") ||
                path === "/_core/maintenance/status" ||
                path === "/_core/startup/status" ||
                path === "/_core/admin/jobs" ||
                request.routeOptions.config.maintenanceRead === true))
    );
}

/** Build an isolated runtime without listening or starting database work on import. */
export async function buildServer({
    config,
    dependencies,
    logger,
    admin,
    authenticated,
    setup,
    background,
    webControl,
    staticRoots = {
        static: resolve("apps/web/.next/static"),
        public: resolve("apps/web/public"),
    },
}: ServerOptions) {
    const trustProxy = trustProxyFromEnv(config.trustProxy);
    const server = Fastify({
        logger: logger ?? { level: "info", redact: REQUEST_LOG_REDACT },
        logController: new LogController({ disableRequestLogging: true }),
        trustProxy,
        bodyLimit: 1_048_576,
        // Body deadlines are owned per request so authenticated archive uploads can extend them.
        requestTimeout: 0,
        connectionTimeout: config.proxyIdleTimeoutMs + 1000,
        forceCloseConnections: "idle",
    });
    const lifecycle = createLifecycle(
        {
            ...dependencies,
            close: async () => {
                const failures: unknown[] = [];
                try {
                    await background?.close();
                } catch (error) {
                    failures.push(error);
                }
                try {
                    await dependencies.close();
                } catch (error) {
                    failures.push(error);
                }
                if (failures.length)
                    throw new AggregateError(
                        failures,
                        "Core resources could not close",
                    );
            },
        },
        config,
        (phase, diagnostic, error, retryAfterMs) =>
            reportCoreFailure("service.failed", "core_dependency", error, {
                context: {
                    phase,
                    ...diagnostic,
                    retryAfterMs,
                    action: "Core remains unavailable and will retry after the reported delay.",
                },
            }),
    );
    const proxy = createNextProxy(
        config.nextOrigin,
        config.proxyIdleTimeoutMs,
        (error, context) =>
            reportCoreFailure("service.failed", "next_proxy", error, {
                method: context?.method,
                status: 502,
                context: {
                    stage: context?.stage,
                    action: "Check the web process health and the connection from core to the web service.",
                },
            }),
    );
    const maintenance = createMaintenance({
        isReady: () => lifecycle.state.ready,
        web: webControl ?? createSupervisorControl(),
        pauseJobs: (options) => {
            if (!background) return Promise.resolve(() => {});
            if (!background.pause)
                return Promise.reject(new MaintenanceError("unsupported"));

            return background.pause(options);
        },
        pauseLifecycle: (signal) => lifecycle.pause(signal),
        pauseProxy: (signal) => proxy.pause(signal),
        quiesceDatabase: (signal) =>
            dependencies.quiesceWeb?.(signal) ??
            Promise.reject(new MaintenanceError("unsupported")),
        report: (code, error, context) =>
            reportCoreFailure("service.failed", "snapshot", error, {
                code,
                context,
            }),
    });
    const ready = () => lifecycle.state.ready && !maintenance.state.active;
    server.addHook("onRoute", (route) => {
        const handler = route.handler;
        route.handler = async function (request, reply) {
            const path = pathname(request.raw.url ?? "/");
            if (maintenanceRead(request, path))
                return handler.call(this, request, reply);
            if (!ready())
                return reply
                    .code(503)
                    .header("Retry-After", "10")
                    .send(unavailable);

            return maintenance.trackOperation(async () => {
                const run = () => handler.call(this, request, reply);
                if (path === "/_core/diagnostics") return run();

                return traceCoreOperation("request.handler", run);
            });
        };
    });

    server.addHook("onRequest", async (request, reply) => {
        startBodyDeadline(request, reply, config.proxyIdleTimeoutMs);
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
            if (
                path === "/_core/health/live" ||
                path === "/_core/health/ready" ||
                path === "/_core/startup/status" ||
                path === "/_core/maintenance/status"
            )
                return;
            if (
                !lifecycle.state.ready ||
                (maintenance.state.active && !maintenanceRead(request, path))
            )
                return reply
                    .code(503)
                    .header("Retry-After", "10")
                    .send(unavailable);

            return;
        }
        if (
            maintenance.state.active &&
            isStatic(path) &&
            ["GET", "HEAD"].includes(request.method)
        )
            return maintenanceStatic(path, request.method, reply, staticRoots);
        if (
            !ready() &&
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
                          maintenance.state.active
                              ? "default-src 'none'; frame-ancestors 'none'"
                              : startupContentSecurityPolicy,
                      )
                      .send(
                          maintenance.state.active
                              ? maintenanceHtml
                              : startupHtml,
                      )
                : reply.send(unavailable);
        }
        reply.hijack();
        proxy.forward(request.raw, reply.raw, {
            host: request.host,
            protocol: request.protocol,
            ip: request.ip,
        });
    });
    // This read-only policy contains no credentials or private instance configuration
    server.get("/_core/diagnostics", async (_request, reply) =>
        reply.type("application/json").send(await browserDiagnostics()),
    );
    server.get("/_core/health/live", async () => ({ status: "ok" }));
    server.get("/_core/startup/status", async () => ({
        ...lifecycle.progress.snapshot(),
        ready: ready(),
        maintenance: maintenance.state.active,
    }));
    server.get("/_core/maintenance/status", async () => ({
        maintenance: maintenance.state.active,
        phase: maintenance.state.phase,
    }));
    server.get("/_core/health/ready", async (_request, reply) =>
        reply
            .code(ready() ? 200 : 503)
            .send({ status: ready() ? "ready" : "unavailable" }),
    );
    let setupLookup: Promise<boolean> | undefined;
    if (!setup)
        server.get("/_core/setup/status", async (_request, reply) => {
            try {
                setupLookup ??= Promise.resolve()
                    .then(() => dependencies.hasAdministrator(lifecycle.signal))
                    .catch((error: unknown) => {
                        const diagnostic = safeDiagnostic(error);
                        if (diagnostic.category !== "admission_busy")
                            lifecycle.markUnavailable();
                        reportCoreFailure(
                            "service.failed",
                            "setup_status",
                            error,
                            {
                                context: { ...diagnostic },
                            },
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
        if (error instanceof MaintenanceError)
            return reply.code(503).send(unavailable);
        const status =
            typeof error === "object" &&
            error !== null &&
            "statusCode" in error &&
            typeof error.statusCode === "number" &&
            error.statusCode >= 400 &&
            error.statusCode < 500
                ? error.statusCode
                : 500;
        if (status >= 500)
            reportCoreRequestFailure("core_request", error, request, status);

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
    if (setup) await server.register(setup, { prefix: "/_core/setup" });
    if (authenticated)
        await server.register(
            async (scope) => {
                scope.addHook("onRequest", authenticated.authorize);
                await scope.register(authenticated.routes);
            },
            { prefix: "/_core" },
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
            !ready() ||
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
        maintenance.stop();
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
        await maintenance.close();
        await lifecycle.close(
            Math.max(
                1,
                config.shutdownTimeoutMs - (Date.now() - shutdownStarted),
            ),
        );
    });

    return { server, lifecycle, maintenance, ready };
}
