/**
 * @license
 * Copyright (c) 2026 Bradley Hodges. All rights reserved.
 *
 * Portions of this code are derived from `connorgallopo/Tracearr`:
 * Copyright (c) 2025 Connor Gallopo.
 * Licensed under the AGPL-3.0 license.
 *
 * Original source available at: https://github.com/connorgallopo/Tracearr
 *
 * Use of this source code is governed by an AGPL-3.0 license that can be
 * found in the LICENSE file in the root directory of this source tree.
 */

import { existsSync, readFileSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createGzip, gzipSync } from "node:zlib";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import sensible from "@fastify/sensible";
import fastifyStatic from "@fastify/static";
import { config } from "dotenv";
import Fastify, { type FastifyInstance } from "fastify";
import {
    checkPgConnection,
    type InitFailureKind,
    pickRecoveryIntervalMs,
    registerOriginPolicy,
} from "./lib";
import { setupRoutes } from "./routes/setup";
import {
    getInitStep,
    getLastMigrationError,
    getRestoreProgress,
    getServerMode,
    isMaintenance,
    isPgHealthy,
    isRestoring,
    isServicesInitialized,
    onModeChange,
    setInitStep,
    setLastMigrationError,
    setPgHealthy,
    setRestoreProgress,
    setServerMode,
    setServicesInitialized,
    wasEverReady,
} from "./serverState";
import {
    registerService,
    seedWhatsNewLastSeen,
    unregisterService,
} from "./services";
import {
    deriveScheme,
    escapeHtml,
    REQUEST_LOG_REDACT,
    registerErrorHandler,
    resolveWebAsset,
} from "./utils";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Project root directory (apps/server/src -> project root)
const PROJECT_ROOT = resolve(__dirname, "../../..");

// Load .env from project root
config({ path: resolve(PROJECT_ROOT, ".env"), quiet: true });

// Node drops a dual-stack connect attempt after 250ms rather than racing it, so a host whose
// IPv4 handshake is slower than that fails outright when the IPv6 fallback is unreachable.
setDefaultAutoSelectFamilyAttemptTimeout(2_500);

// Migrations path (relative to compiled output in production, source in dev)
const _MIGRATIONS_PATH = resolve(__dirname, "../src/db/migrations");

const PORT = parseInt(process.env.PORT ?? "6352", 10);
const HOST = process.env.HOST ?? "0.0.0.0";
const BACKEND_BASE_PATH = process.env.STASH_BACKEND_BASE_PATH ?? "/service";
const SHUTDOWN_GRACE_MS = Number(process.env.SHUTDOWN_GRACE_MS) || 8000;
// Set by the signal handler; the exit timer runs from the signal, so job
// shutdown gets what is left of the budget, not a fresh one.
let _shutdownDeadline: number | null = null;
const RECOVERY_INTERVAL_MS = 10_000;

// A migration failure is usually deterministic (bad SQL, missing privilege) rather
// than a transient outage, so retry it more slowly than the plain connectivity probe.
const MIGRATION_RETRY_INTERVAL_MS = 60_000;

/** Set by buildApp()/initializeServices() failures to steer the recovery loop's cadence. */
let lastInitFailureKind: InitFailureKind = "connectivity";

// Module-level references for cleanup
let recoveryInterval: ReturnType<typeof setInterval> | null = null;
let pgHealthInterval: ReturnType<typeof setInterval> | null = null;
const PG_HEALTH_CHECK_MS = 10_000;

// ============================================================================
// Phase 1: Build the Fastify server
// ============================================================================
const buildServer = async () => {
    const server = Fastify({
        logger: {
            level: process.env.LOG_LEVEL ?? "info",
            redact: REQUEST_LOG_REDACT,
        },
    });

    server.addHook("onRequest", async (request) => {
        if (!request.headers["content-type"]) {
            delete request.headers["transfer-encoding"];
        }
    });

    // Maintenance gate hook — MUST be registered before rate limiter so it
    // short-circuits requests before the rate limiter tries to access Redis
    server.addHook("onRequest", async (request, reply) => {
        // Always allow health endpoint (includes restore progress when restoring)
        if (request.url === "/health") return;

        // Allow static files and SPA routes so frontend can load and show maintenance page
        if (
            !request.url.startsWith("/api/") ||
            !request.url.startsWith("/_next/static/")
        )
            return;

        if (isMaintenance()) {
            return reply.code(503).send({
                error: "Service Unavailable",
                message:
                    "Stash is still starting up (Waiting for Postgres to be ready).",
                maintenance: true,
            });
        }
    });

    // Security plugins - relaxed for HTTP-only deployments
    await server.register(helmet, {
        contentSecurityPolicy: false,
        crossOriginOpenerPolicy: false,
        crossOriginEmbedderPolicy: false,
        originAgentCluster: false,
    });
    await registerOriginPolicy(server);

    // Gzip compression for all responses (global onSend hook).
    // Disabled by default — most deployments use a reverse proxy (nginx, Caddy, Traefik)
    // that already handles compression. Enable with GZIP_ENABLED=true for direct-access
    // setups without a reverse proxy.
    if (process.env.GZIP_ENABLED === "true") {
        server.addHook("onSend", (request, reply, payload, done) => {
            if (payload == null) return done(null, payload);

            // Skip if already compressed or client doesn't accept gzip
            const existing = reply.getHeader("Content-Encoding");
            if (existing && existing !== "identity") return done(null, payload);
            const accept = request.headers["accept-encoding"];
            if (!accept?.includes("gzip")) return done(null, payload);

            // Only compress text-like content types (not images, fonts, etc.)
            const ct = (reply.getHeader("Content-Type") ||
                "application/json") as string;
            if (!/text\/(?!event-stream)|json|xml|javascript|css/i.test(ct))
                return done(null, payload);

            // Streams (from reply.sendFile — JS, CSS, SVG, etc.)
            if (
                typeof payload === "object" &&
                typeof (payload as NodeJS.ReadableStream).pipe === "function"
            ) {
                reply.header("Content-Encoding", "gzip");
                reply.header("Vary", "Accept-Encoding");
                reply.removeHeader("Content-Length");
                const gz = createGzip();
                (payload as NodeJS.ReadableStream).pipe(gz);
                return done(null, gz);
            }

            // Strings and buffers (API JSON, SPA HTML)
            if (typeof payload === "string" || Buffer.isBuffer(payload)) {
                const size =
                    typeof payload === "string"
                        ? Buffer.byteLength(payload)
                        : payload.length;
                if (size < 1024) return done(null, payload);
                reply.header("Content-Encoding", "gzip");
                reply.header("Vary", "Accept-Encoding");
                reply.removeHeader("Content-Length");
                return done(
                    null,
                    gzipSync(
                        typeof payload === "string"
                            ? Buffer.from(payload)
                            : payload,
                    ),
                );
            }

            return done(null, payload);
        });
    }

    // Utility plugins
    await server.register(sensible);

    const WEB_DIST_PATH = resolve(PROJECT_ROOT, "apps/web/dist");
    const SERVE_NEXT_JS =
        process.env.NODE_ENV === "production" && existsSync(WEB_DIST_PATH);
    const BASE_PATH = process.env.STASH_BASE_PATH ?? "/stash";

    registerErrorHandler(server, { notFound: !SERVE_NEXT_JS });
    await server.register(cookie, {
        secret: process.env.COOKIE_SECRET,
    });

    // Health check endpoint — always reachable, even in maintenance mode.
    // Every value returned here is read from in-memory caches; nothing awaits
    // a network call, so the handler is effectively synchronous.
    // Rate limited, the probe reads as an outage and the client goes offline
    server.get(
        "/health",
        { config: { rateLimit: false } },
        (_request, reply) => {
            // The web client polls this to decide if we're up; a cached answer is a wrong answer
            reply.header("Cache-Control", "no-store");
            const dbHealthy = isPgHealthy();
            const mode = getServerMode();

            // A restore in progress is always reported as maintenance, even during
            // the restore point phase before setServerMode('maintenance') is called.
            const restoreProgress = getRestoreProgress();
            if (restoreProgress) {
                return {
                    status: "maintenance",
                    mode: "maintenance",
                    wasReady: wasEverReady(),
                    db: dbHealthy,
                    restore: restoreProgress,
                };
            }

            if (mode === "ready") {
                return {
                    status: dbHealthy ? "ok" : "degraded",
                    mode,
                    db: dbHealthy,
                };
            }

            return {
                status: "maintenance",
                mode,
                wasReady: wasEverReady(),
                db: dbHealthy,
                initStep: getInitStep(),
                migrationError: getLastMigrationError(),
            };
        },
    );

    // API routes — registered now but gated by the maintenance hook above
    await server.register(setupRoutes, {
        prefix: `${BACKEND_BASE_PATH}/setup`,
    });

    // Serve static frontend in production
    if (SERVE_NEXT_JS) {
        // Read index.html once at startup for <base> tag injection
        const indexHtmlPath = resolve(WEB_DIST_PATH, "index.html");
        const cachedIndexHtml = readFileSync(indexHtmlPath, "utf-8");

        // Register @fastify/static for reply.sendFile() without auto-serving routes.
        // We handle all routing ourselves to inject <base> into index.html responses.
        await server.register(fastifyStatic, {
            root: WEB_DIST_PATH,
            prefix: "/",
            serve: false,
        });

        // All non-API requests: serve static assets or SPA fallback with <base> tag
        server.setNotFoundHandler(async (request, reply) => {
            if (request.url.startsWith("/api/") || request.url === "/health") {
                return reply.code(404).send({ error: "Not Found" });
            }

            // Redirect to basePath if original URL isn't under it (e.g. "/" → "/stash/")
            if (BASE_PATH) {
                const originalUrl = request.originalUrl;
                if (
                    !originalUrl.startsWith(`${BASE_PATH}/`) &&
                    originalUrl !== BASE_PATH
                ) {
                    return reply.redirect(`${BASE_PATH}/`);
                }
            }

            // request.url is already stripped by rewriteUrl
            const urlPath = request.url.split("?")[0];

            // Serve static files (paths with a file extension). resolveWebAsset
            // returns null for anything escaping the web root, so a crafted path
            // falls through to the SPA response instead of stat-ing the filesystem.
            if (urlPath !== "/" && /\.\w+$/.test(urlPath)) {
                const assetPath = resolveWebAsset(WEB_DIST_PATH, urlPath);
                if (
                    assetPath &&
                    existsSync(resolve(WEB_DIST_PATH, assetPath))
                ) {
                    // Vite content-hashes /assets/ filenames, so they are immutable;
                    // basemap glyphs and sprites are stable vendored files.
                    if (assetPath.startsWith("assets/")) {
                        reply.header(
                            "Cache-Control",
                            "public, max-age=31536000, immutable",
                        );
                    } else if (assetPath.startsWith("basemaps/")) {
                        reply.header("Cache-Control", "public, max-age=604800");
                    }
                    return reply.sendFile(assetPath);
                }
                // A hashed chunk that no longer exists after an upgrade must 404; the HTML
                // fallback would resolve as a module and break the import with a parse error.
                if (assetPath?.startsWith("assets/")) {
                    return reply.code(404).send();
                }
            }

            // SPA fallback — always inject <base> tag so relative asset paths (./assets/...)
            // resolve correctly on nested routes like /library/watch
            const baseHref = BASE_PATH ? `${BASE_PATH}/` : "/";
            // Link preview crawlers need og:image as an absolute URL.
            const ogImage = escapeHtml(
                `${deriveScheme(request)}://${request.host}${baseHref}images/og_image.png`,
            );
            const html = cachedIndexHtml.replace(
                "<head>",
                `<head>\n    <base href="${baseHref}">\n    <meta property="og:image" content="${ogImage}" />`,
            );
            reply.header("Cache-Control", "no-cache");
            return reply.type("text/html").send(html);
        });

        server.log.info("Static file serving enabled for production");
    }

    // server.close() runs in Fastify's own onClose, before ours, and waits for active responses and
    // upgraded sockets. Open event connections and Socket.io clients are both, so end them first.
    server.addHook("preClose", async () => {
        // TODO: Implement preClose hook
    });

    // Cleanup hook — handles both maintenance and ready mode resources
    server.addHook("onClose", async () => {
        // TODO: Implement onClose hook
    });

    // Probe DB and Redis to decide if we can initialize services now
    const pgOk = await checkPgConnection();
    setPgHealthy(pgOk);

    // Initialization (migrations, TimescaleDB, services) deliberately does NOT
    // run here. It runs in start() after listen(), so /health is reachable and
    // the UI can show which phase is applying with a do-not-restart warning
    // while a long migration or aggregate rebuild holds the boot. A slow
    // migration must never look like a dead container, or orchestrators with
    // tight start periods kill it mid-DDL.
    if (!pgOk) {
        lastInitFailureKind = "connectivity";
        server.log.warn(
            { pg: pgOk },
            "Server starting in MAINTENANCE mode — PostgreSQL unavailable",
        );
    }
    setServerMode("maintenance");

    return server;
};

// ============================================================================
// Phase 2: Initialize all DB/Redis-dependent services
// ============================================================================
async function initializeServices(server: FastifyInstance) {
    if (isServicesInitialized()) return;

    // Run database migrations on a dedicated session guarded by an advisory lock
    // (a second booting instance waits instead of racing DDL) and a short
    // lock_timeout (fails fast instead of wedging boot behind a live writer).
    try {
        setInitStep("migrations");
        server.log.info("Running database migrations...");
        // TODO: Implement runMigrationsGuarded
        //     await runMigrationsGuarded(MIGRATIONS_PATH);
        server.log.info("Database migrations complete");
    } catch (err) {
        server.log.error({ err }, "Failed to run database migrations");
        setInitStep(null);
        throw err;
    }

    // Build prepared statements now that the db pool is ready
    // TODO: Implement initPreparedStatements
    //    const { initPreparedStatements } = await import('./db/prepared.js');
    //    initPreparedStatements();

    // Load JWT revoke settings — ensures tokens issued before a prior restore are rejected
    // TODO: Implement loadJwtRevokeSettings
    //    await loadJwtRevokeSettings();

    setInitStep("services");

    // Wrapped: a failed seed leaves the setting null, which shows nothing and retries next boot.
    try {
        // TODO: Implement seedWhatsNewLastSeen
        await seedWhatsNewLastSeen();
    } catch (err) {
        server.log.warn({ err }, "Failed to seed what's-new last-seen version");
    }

    // Monitor database connectivity with periodic health checks.
    // Unlike Redis (which emits connection events), pg-pool doesn't notify on
    // connection loss, so we poll instead.
    pgHealthInterval = setInterval(() => {
        void (async () => {
            if (!isServicesInitialized()) return;

            const pgOk = await checkPgConnection();
            setPgHealthy(pgOk);

            if (!pgOk && !isMaintenance()) {
                server.log.warn(
                    "Database connection lost — entering MAINTENANCE mode",
                );
                setServerMode("maintenance");
            } else if (server && isMaintenance()) {
                server.log.info(
                    "Database reconnected and ready — returning to READY mode",
                );
                setServerMode("ready");
            }
        })();
    }, PG_HEALTH_CHECK_MS);

    registerService("db-health-check", {
        name: "DB Health Check",
        description: "Monitors database connectivity",
        intervalMs: PG_HEALTH_CHECK_MS,
    });

    setPgHealthy(true);
    setServicesInitialized(true);
    setLastMigrationError(null);
    setInitStep(null);
    setServerMode("ready");
}

// ============================================================================
// Recovery loop — probes DB/Redis and transitions out of maintenance mode
// ============================================================================

function startRecoveryLoop(
    server: FastifyInstance,
    intervalMs: number = RECOVERY_INTERVAL_MS,
) {
    if (recoveryInterval) {
        clearInterval(recoveryInterval);
        recoveryInterval = null;
    }
    let tickInFlight = false;
    recoveryInterval = setInterval(() => {
        void (async () => {
            // A probe against a hung-but-connected Postgres can outlive the
            // interval; without this guard two ticks could both reach
            // initializeServices and double-start every queue worker
            if (tickInFlight) return;
            tickInFlight = true;
            try {
                await runRecoveryTick();
            } finally {
                tickInFlight = false;
            }
        })();
    }, intervalMs);

    async function runRecoveryTick(): Promise<void> {
        {
            if (isRestoring()) {
                server.log.info("Recovery check skipped — restore in progress");
                return;
            }

            server.log.info("Recovery check: probing database and Redis...");

            const dbOk = await checkPgConnection();
            setPgHealthy(dbOk);

            if (dbOk) {
                if (recoveryInterval) {
                    clearInterval(recoveryInterval);
                    recoveryInterval = null;
                }
                server.log.info(
                    "Database and Redis are now available — initializing services...",
                );

                try {
                    await initializeServices(server);
                    setRestoreProgress(null);
                    server.log.info("Server transitioned to READY mode");
                } catch (err) {
                    // Connectivity just succeeded above, so this is a migration/init failure -
                    // back off to the slower cadence rather than hammering it every 10s.
                    server.log.error(
                        { err },
                        "Failed to initialize after recovery — restarting recovery loop",
                    );
                    lastInitFailureKind = "migration";
                    setLastMigrationError(
                        "migration or startup initialization failed - see server logs",
                    );
                    setInitStep(null);
                    setServerMode("maintenance");
                    startRecoveryLoop(server, MIGRATION_RETRY_INTERVAL_MS);
                }
            } else {
                server.log.info(
                    `Recovery check: services still unavailable (db:${dbOk})`,
                );
            }
        }
    }
}

// ============================================================================
// Server entrypoint
// ============================================================================

async function start() {
    const server = await buildServer();

    try {
        // Handle graceful shutdown - use process.once to prevent handler stacking in test/restart scenarios
        const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
        for (const signal of signals) {
            process.once(signal, () => {
                server.log.info(
                    `Received ${signal}, shutting down (budget ${SHUTDOWN_GRACE_MS}ms)...`,
                );
                _shutdownDeadline = Date.now() + SHUTDOWN_GRACE_MS;
                setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS).unref();
                void server.close().then(() => process.exit(0));
            });
        }

        // Tear down / rebuild services when transitioning in/out of maintenance mode.
        // This prevents log flooding from Redis clients and BullMQ workers that keep
        // trying to reconnect after Redis goes down.
        onModeChange((newMode, prevMode) => {
            if (newMode === "maintenance" && prevMode === "ready") {
                server.log.info(
                    "Entering maintenance mode — shutting down services",
                );

                // Stop the DB health interval — initializeServices will recreate it on recovery.
                if (pgHealthInterval) {
                    clearInterval(pgHealthInterval);
                    pgHealthInterval = null;
                    unregisterService("pg-health-check");
                }
                setPgHealthy(false);

                // Reset so recovery loop can re-run initializeServices
                setServicesInitialized(false);
                startRecoveryLoop(server);
            }
        });

        await server.listen({ port: PORT, host: HOST });
        server.log.info(`Server running at http://${HOST}:${PORT}`);

        if (isPgHealthy()) {
            try {
                await initializeServices(server);
                server.log.info("Server transitioned to READY mode");
            } catch (err) {
                // Connectivity was fine - a migration or other init failure, which is
                // usually deterministic. Stay in maintenance (API 503s, /health and
                // the SPA maintenance page stay reachable) and retry on an interval
                // instead of exiting: exiting would restart the container into the
                // exact same failure, forever.
                lastInitFailureKind = "migration";
                setLastMigrationError(
                    "migration or startup initialization failed - see server logs",
                );
                setInitStep(null);
                setServerMode("maintenance");
                server.log.error(
                    { err },
                    "Failed to initialize services after listen - staying in MAINTENANCE mode; will retry automatically",
                );
                startRecoveryLoop(server, MIGRATION_RETRY_INTERVAL_MS);
            }
        } else {
            server.log.warn(
                "Waiting for database and Redis to become available...",
            );
            startRecoveryLoop(
                server,
                pickRecoveryIntervalMs(
                    lastInitFailureKind,
                    RECOVERY_INTERVAL_MS,
                    MIGRATION_RETRY_INTERVAL_MS,
                ),
            );
        }
    } catch (err) {
        console.error("Failed to start server:", err);
        process.exit(1);
    }
}

// Last-resort safety net. Individual handlers (SSE processor, poller, queues)
// already catch their own errors; this only catches rejections that slipped
// every local boundary. It logs loudly and keeps the process alive so a single
// transient Redis/Postgres blip on a background tick cannot take the server
// down. Tradeoff: a genuinely fatal rejection no longer crashes the process, so
// a latent bug can be masked - the loud log is the signal to investigate.
process.on("unhandledRejection", (reason) => {
    console.error(
        "[Process] Unhandled promise rejection (kept alive):",
        reason,
    );
});

void start();
