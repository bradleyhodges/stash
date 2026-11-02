import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

test("built artifact imports quietly and launches live before an unavailable database recovers", async () => {
    const module = await import("../dist/index.js");
    assert.equal(typeof module.start, "function");
    const reservation = createServer();
    await new Promise((resolve) => reservation.listen(0, "127.0.0.1", resolve));
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    const directory = await mkdtemp(join(tmpdir(), "stash-core-runtime-"));
    const child = spawn(
        process.execPath,
        ["--conditions=react-server", "dist/index.js"],
        {
            cwd: new URL("../", import.meta.url),
            windowsHide: true,
            env: {
                ...process.env,
                STASH_DATA_DIR: directory,
                HOST: "127.0.0.1",
                PORT: String(port),
                DATABASE_URL:
                    "postgres://test:private-secret@127.0.0.1:1/missing",
                DATABASE_CONNECT_TIMEOUT_SECONDS: "1",
            },
            stdio: ["ignore", "pipe", "pipe"],
        },
    );
    let output = "";
    child.stdout.on("data", (chunk) => {
        output += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
        output += chunk.toString();
    });
    try {
        let response;
        for (let attempt = 0; attempt < 100; attempt++) {
            try {
                response = await fetch(
                    `http://127.0.0.1:${port}/_core/health/live`,
                );
                break;
            } catch {
                await delay(50);
            }
        }
        assert.equal(response?.status, 200, output);
        assert.equal(
            (await fetch(`http://127.0.0.1:${port}/_core/health/ready`)).status,
            503,
        );
        assert.equal(
            (await fetch(`http://127.0.0.1:${port}/budget`)).status,
            503,
        );
        assert.doesNotMatch(output, /private-secret|postgres:\/\//);
    } finally {
        const ended = new Promise((resolve) => child.once("exit", resolve));
        child.kill("SIGTERM");
        await ended;
        await rm(directory, { recursive: true, force: true });
    }
});
