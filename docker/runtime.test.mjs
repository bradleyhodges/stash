import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

function run(args, env = process.env) {
    return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, args, { stdio: "ignore", env });
        child.once("error", reject);
        child.once("exit", (code, signal) => resolve({ code, signal }));
    });
}
test("supervisor stops its sibling and reports an unexpected child exit", { timeout: 5000 }, async () => {
    const module = new URL("./api-supervisor.mjs", import.meta.url).href;
    const result = await run(["--input-type=module", "-e", `import { supervise } from ${JSON.stringify(module)}; supervise([["-e", "process.exit(7)"], ["-e", "setInterval(() => {}, 1000)"]], 100);`]);
    assert.equal(result.code, 7);
});
test("supervisor forwards graceful shutdown and exits successfully", { timeout: 5000 }, async () => {
    const module = new URL("./api-supervisor.mjs", import.meta.url).href;
    const result = await run(["--input-type=module", "-e", `import { supervise } from ${JSON.stringify(module)}; supervise([["-e", "setInterval(() => {}, 1000)"]], 100); setTimeout(() => process.emit("SIGTERM"), 100);`]);
    assert.equal(result.code, 0);
});
test("cron packaging resolves its runtime dependencies independently of the workspace", async () => {
    const destination = await mkdtemp(path.join(os.tmpdir(), "stash-cron-"));
    try {
        assert.equal((await run(["docker/package-cron.mjs", destination])).code, 0);
        const isolatedRequire = createRequire(path.join(destination, "package.json"));
        const { CronJob } = isolatedRequire("cron");
        const job = CronJob.from({ cronTime: "*/5 * * * *", onTick() {}, start: false });
        assert.ok(job.nextDate().isValid);
    } finally {
        await rm(destination, { recursive: true, force: true });
    }
});

test("healthcheck requires the health response and never follows a login redirect", async () => {
    let mode = "redirect";
    const server = createServer((request, response) => {
        assert.equal(request.headers.authorization, "Bearer smoke-health-secret");
        if (mode === "redirect") {
            response.writeHead(302, { location: "/login" });
            response.end();
        } else response.end(mode === "ready" ? "OK" : "Login");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const env = { ...process.env, PORT: String(server.address().port), SECRET_HEALTHCHECK_AUTH_KEY: "smoke-health-secret" };
    try {
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        mode = "login";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 1);
        mode = "ready";
        assert.equal((await run(["docker/healthcheck.mjs"], env)).code, 0);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
