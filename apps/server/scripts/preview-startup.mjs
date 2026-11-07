import { createServer } from "node:http";

import { buildStartup } from "./build-startup.mjs";

// This loopback-only tool deliberately simulates status. It is never bundled into core.
const port = Number(process.env.STARTUP_PREVIEW_PORT ?? 6355);
if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("STARTUP_PREVIEW_PORT must be between 1 and 65535.");

const origin = `http://127.0.0.1:${port}`;
let building;

/** Return stable example states so designers can inspect each stage at their own pace. */
const previewStatus = (state) => {
    const current = state === "starting" ? 0 : state === "pending" ? -1 : 2;
    return {
        ready: false,
        maintenance: state === "maintenance",
        percent: current === 2 ? 55 : 0,
        elapsedSeconds: current === 2 ? 10 : 0,
        retrySeconds: state === "retry" ? 30 : null,
        estimateSeconds: state === "migrations" ? 40 : null,
        tasks: ["connectivity", "recovery", "migrations", "web"].map(
            (id, index) => ({
                id,
                status:
                    index < current
                        ? "complete"
                        : index > current
                          ? "pending"
                          : state === "retry"
                            ? "waiting"
                            : "active",
                detail:
                    id === "migrations" && current === 2
                        ? "3 of 15 updates checked"
                        : null,
            }),
        ),
    };
};

/** Rebuild on refresh and serve the actual production document with its exact CSP. */
const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    try {
        if (request.method !== "GET" && request.method !== "HEAD") {
            response.writeHead(405, { Allow: "GET, HEAD" }).end();
            return;
        }
        const url = new URL(request.url ?? "/", origin);
        if (url.pathname === "/_core/startup/status") {
            const state =
                new URL(
                    request.headers.referer ?? "/",
                    origin,
                ).searchParams.get("state") ?? "starting";
            response.writeHead(state === "offline" ? 503 : 200, {
                "Content-Type": "application/json",
            });
            response.end(JSON.stringify(previewStatus(state)));
            return;
        }
        if (url.pathname !== "/") {
            response.writeHead(404).end("Not found");
            return;
        }

        // Coalesce simultaneous refreshes and serialize writes to the same artifact.
        building ??= buildStartup().finally(() => {
            building = undefined;
        });
        const page = await building;
        response.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": page.contentSecurityPolicy,
        });
        response.end(request.method === "HEAD" ? undefined : page.html);
    } catch (error) {
        console.error("Startup preview failed:", error);
        response.writeHead(500, {
            "Content-Type": "text/plain; charset=utf-8",
        });
        response.end("Startup build failed. Check the terminal for details.");
    }
});

server.on("error", (error) => {
    console.error("Startup preview could not listen:", error.message);
    process.exitCode = 1;
});
server.listen(port, "127.0.0.1", () => {
    console.log(`Startup preview: ${origin}`);
    console.log(
        "Edit src/startup, then refresh. Status is simulated; no database or web app is started.",
    );
    console.log(
        "Preview states: ?state=pending, migrations, retry, maintenance, offline",
    );
});
