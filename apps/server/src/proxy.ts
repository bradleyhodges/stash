import {
    Agent,
    type IncomingHttpHeaders,
    type IncomingMessage,
    type ServerResponse,
    request as sendRequest,
} from "node:http";
import type { Duplex } from "node:stream";

import { waitUnlessAborted } from "./lib/abort.js";

const hopHeaders = new Set([
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
]);

function headersForHop(headers: IncomingHttpHeaders): IncomingHttpHeaders {
    const result = { ...headers };
    for (const name of (headers.connection ?? "").split(","))
        delete result[name.trim().toLowerCase()];
    for (const name of hopHeaders) delete result[name];

    return result;
}

export interface ForwardedPeer {
    host: string;
    protocol: string;
    ip: string;
}

function requestHeaders(req: IncomingMessage, peer: ForwardedPeer) {
    const headers = headersForHop(req.headers);
    // Next trusts forwarded metadata from this loopback process, so rebuild it at the boundary.
    for (const name of Object.keys(headers))
        if (name.startsWith("x-forwarded-") || name === "forwarded")
            delete headers[name];
    headers.host = peer.host;
    headers["x-forwarded-host"] = peer.host;
    headers["x-forwarded-proto"] = peer.protocol === "https" ? "https" : "http";
    headers["x-forwarded-for"] = peer.ip;

    return headers;
}

/** Raw HTTP forwarding preserves Next request bodies, response streams and cookie arrays. */
export function createNextProxy(
    origin: URL,
    idleTimeoutMs: number,
    report: (
        error: unknown,
        context?: { method?: string; stage: string },
    ) => void,
) {
    const agent = new Agent({
        keepAlive: true,
        maxSockets: 128,
        maxFreeSockets: 16,
        timeout: idleTimeoutMs,
    });
    const active = new Set<ReturnType<typeof sendRequest>>();
    const upgraded = new Set<Duplex>();
    let draining = false;
    let paused = false;
    const options = {
        hostname: origin.hostname.replace(/^\[|\]$/g, ""),
        port: origin.port || 80,
        agent,
    };

    function forward(
        req: IncomingMessage,
        res: ServerResponse,
        peer: ForwardedPeer,
    ) {
        if (paused) {
            res.writeHead(503, {
                "content-type": "application/json",
                "cache-control": "no-store",
                "retry-after": "10",
            });
            res.end(
                JSON.stringify({
                    error: "Service unavailable",
                    maintenance: true,
                }),
            );

            return;
        }
        const downstream = res.socket;
        res.once("finish", () => {
            if (draining) downstream?.end();
        });
        const upstream = sendRequest({
            ...options,
            method: req.method,
            path: req.url,
            headers: requestHeaders(req, peer),
        });
        active.add(upstream);
        upstream.setTimeout(idleTimeoutMs, () =>
            upstream.destroy(new Error("Upstream idle timeout")),
        );
        const cancel = () => upstream.destroy();
        req.once("aborted", cancel);
        res.once("close", cancel);
        upstream.once("close", () => {
            active.delete(upstream);
            req.removeListener("aborted", cancel);
            res.removeListener("close", cancel);
        });
        upstream.once("error", (error) => {
            if (!req.aborted && !res.destroyed)
                report(error, { method: req.method, stage: "request" });
            if (res.destroyed) return;
            if (res.headersSent) {
                res.destroy();

                return;
            }
            res.writeHead(502, {
                "content-type": "application/json",
                "cache-control": "no-store",
            });
            res.end(JSON.stringify({ error: "Web service unavailable" }));
        });
        upstream.once("response", (response) => {
            res.writeHead(
                response.statusCode ?? 502,
                headersForHop(response.headers),
            );
            response.once("error", (error) => {
                if (!req.aborted && !res.destroyed)
                    report(error, { method: req.method, stage: "response" });
                res.destroy();
            });
            response.once("aborted", () => res.destroy());
            res.once("close", () => response.destroy());
            response.pipe(res);
        });
        req.pipe(upstream);
    }

    function upgrade(
        req: IncomingMessage,
        socket: Duplex,
        head: Buffer,
        peer: ForwardedPeer,
    ) {
        if (paused) {
            socket.destroy();

            return;
        }
        const headers = requestHeaders(req, peer);
        headers.connection = "Upgrade";
        headers.upgrade = "websocket";
        const upstream = sendRequest({
            ...options,
            method: "GET",
            path: req.url,
            headers,
        });
        active.add(upstream);
        upstream.setTimeout(idleTimeoutMs, () => upstream.destroy());
        const cancel = () => upstream.destroy();
        socket.once("close", cancel);
        upstream.once("close", () => active.delete(upstream));
        upstream.once("error", () => socket.destroy());
        upstream.once("response", () => {
            upstream.destroy();
            socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
        });
        upstream.once("upgrade", (response, target, targetHead) => {
            socket.removeListener("close", cancel);
            upgraded.add(socket);
            upgraded.add(target);
            const clean = () => {
                upgraded.delete(socket);
                upgraded.delete(target);
                socket.destroy();
                target.destroy();
            };
            socket.once("error", clean);
            target.once("error", clean);
            socket.once("close", clean);
            target.once("close", clean);
            target.setTimeout(idleTimeoutMs, clean);
            const lines = response.rawHeaders.reduce<string[]>(
                (list, value, index, values) => {
                    if (index % 2 === 0)
                        list.push(`${value}: ${values[index + 1]}`);

                    return list;
                },
                [],
            );
            socket.write(
                `HTTP/1.1 101 Switching Protocols\r\n${lines.join("\r\n")}\r\n\r\n`,
            );
            if (head.length) target.write(head);
            if (targetHead.length) socket.write(targetHead);
            socket.pipe(target).pipe(socket);
        });
        upstream.end();
    }

    return {
        forward,
        upgrade,
        async pause(signal: AbortSignal) {
            signal.throwIfAborted();
            paused = true;
            const resume = () => {
                paused = false;
            };
            for (const socket of upgraded) socket.destroy();
            try {
                await waitUnlessAborted(
                    Promise.all(
                        [...active].map(
                            (request) =>
                                new Promise<void>((resolve) =>
                                    request.once("close", resolve),
                                ),
                        ),
                    ),
                    signal,
                );
                agent.destroy();

                return resume;
            } catch (error) {
                resume();
                throw error;
            }
        },
        drain() {
            draining = true;
        },
        close() {
            for (const request of active) request.destroy();
            for (const socket of upgraded) socket.destroy();
            agent.destroy();
        },
    };
}
