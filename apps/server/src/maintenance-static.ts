import { open, realpath } from "node:fs/promises";
import { extname, isAbsolute, relative, resolve } from "node:path";

import type { FastifyReply } from "fastify";

const types: Record<string, string> = {
    ".js": "application/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".map": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
};

/** Serve only existing public assets while Next is stopped; never follow a path outside its root. */
export async function maintenanceStatic(
    path: string,
    method: string,
    reply: FastifyReply,
    roots: { static: string; public: string },
) {
    const isIcon = path === "/favicon.ico";
    const directory = isIcon ? roots.public : roots.static;
    const filename = isIcon
        ? "favicon.ico"
        : path.slice("/_next/static/".length);
    let file: Awaited<ReturnType<typeof open>> | undefined;
    try {
        const root = await realpath(directory);
        const target = await realpath(resolve(root, filename));
        const within = relative(root, target);
        if (!within || within.startsWith("..") || isAbsolute(within))
            return reply.code(404).send();
        file = await open(target, "r");
        const info = await file.stat();
        if (!info.isFile()) {
            await file.close();

            return reply.code(404).send();
        }
        reply
            .header("Content-Length", info.size)
            .header("X-Content-Type-Options", "nosniff")
            .type(types[extname(target)] ?? "application/octet-stream");
        if (method === "HEAD") {
            await file.close();

            return reply.send();
        }

        return reply.send(file.createReadStream());
    } catch {
        await file?.close().catch(() => {});

        return reply.code(404).send();
    }
}
