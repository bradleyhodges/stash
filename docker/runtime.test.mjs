import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";

function run(args, env = process.env) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, args, { stdio: "ignore", env });
        child.once("error", reject);
        child.once("exit", (code, signal) => resolve({ code, signal }));
    });
}
test("healthcheck requires the health response and never follows a login redirect", async () => {
    let mode = "redirect";
    let webMode = "missing";
    const server = createServer((request, response) => {
        if (request.url === "/health") {
            if (webMode === "missing") response.writeHead(503);
            if (webMode === "redirect") response.writeHead(302, { location: "/auth" });
            response.end(webMode === "ready" ? "OK" : "Unavailable");
            return;
        }
        assert.equal(request.url, "/_core/health/ready");
        assert.equal(request.headers.authorization, undefined);
        if (mode === "redirect") {
            response.writeHead(302, { location: "/login" });
            response.end();
        } else response.end(mode === "ready" ? '{"status":"ready"}' : "Login");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const env = { ...process.env, PORT: String(server.address().port) };
    try {
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        mode = "login";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        mode = "ready";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        webMode = "redirect";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        webMode = "wrong-body";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        webMode = "ready";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 0);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
