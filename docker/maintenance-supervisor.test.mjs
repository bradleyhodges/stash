import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { superviseCore } from "./core-supervisor.mjs";

for (const mode of [
    "normal",
    "cancel-pause",
    "pause-deadline",
    "shutdown-paused",
    "restart-fails",
    "lease-expiry",
]) {
    test(`Supervised process tree snapshot: ${mode}`, {
        skip:
            !["linux", "win32"].includes(process.platform) ||
            (process.platform === "win32" && mode === "pause-deadline"),
        timeout: 10_000,
    }, async (t) => {
        const directory = await mkdtemp(join(tmpdir(), "stash-supervisor-"));
        const children = [];
        t.after(async () => {
            for (const child of children) {
                if (
                    process.platform === "win32" &&
                    child.exitCode === null &&
                    child.signalCode === null
                ) {
                    await new Promise((done) =>
                        execFile(
                            "taskkill.exe",
                            ["/PID", String(child.pid), "/T", "/F"],
                            { windowsHide: true },
                            done,
                        ),
                    );
                    continue;
                }
                if (child.group) {
                    try {
                        process.kill(-child.pid, "SIGKILL");
                    } catch {}
                }
                child.kill("SIGKILL");
            }
            await rm(directory, { recursive: true, force: true });
        });
        const reservation = createServer();
        await new Promise((resolve) =>
            reservation.listen(0, "127.0.0.1", resolve),
        );
        const port = reservation.address().port;
        await new Promise((resolve) => reservation.close(resolve));
        const env = { ...process.env };
        const argumentsForFixture = [
            mode,
            String(port),
            join(directory, "writes"),
            join(directory, "marker"),
        ];
        const signals = new EventEmitter();
        let completed = false,
            stderr = "";
        const result = await superviseCore(
            [
                {
                    name: "core",
                    args: [
                        fileURLToPath(
                            new URL(
                                "./fixtures/maintenance-core.mjs",
                                import.meta.url,
                            ),
                        ),
                        ...argumentsForFixture,
                    ],
                    env,
                },
                {
                    name: "web",
                    args: [
                        fileURLToPath(
                            new URL(
                                "./fixtures/maintenance-web.mjs",
                                import.meta.url,
                            ),
                        ),
                        ...argumentsForFixture,
                    ],
                    env,
                    readyPort: port,
                },
            ],
            {
                signals,
                graceMs: process.platform === "win32" ? 3000 : 500,
                pauseMs: mode === "pause-deadline" ? 50 : 3000,
                webReadyMs: 3000,
                snapshotLeaseMs: mode === "lease-expiry" ? 50 : 5000,
                log: () => {},
                spawnChild(executable, args, options) {
                    const child = spawn(executable, args, {
                        ...options,
                        stdio: Array.isArray(options.stdio)
                            ? ["ignore", "ignore", "pipe", "ipc"]
                            : ["ignore", "ignore", "pipe"],
                    });
                    child.group = options.detached;
                    children.push(child);
                    child.stderr.on("data", (value) => {
                        stderr += value.toString();
                    });
                    child.on("message", (message) => {
                        if (
                            ["done", "shutdown-paused"].includes(
                                message.fixture,
                            )
                        ) {
                            completed = true;
                            signals.emit("SIGTERM");
                        }
                    });
                    return child;
                },
            },
        );
        assert.equal(stderr, "");
        if (["restart-fails", "lease-expiry"].includes(mode))
            assert.ok(result > 0);
        else {
            // Windows forcefully terminates the fixture core during intentional shutdown.
            assert.equal(result, process.platform === "win32" ? 1 : 0);
            assert.equal(completed, true);
        }
    });
}
