import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { ProError } from "../../src/services/pro/errors.js";
import { createProService } from "../../src/services/pro/service.js";
import { proFixtureKey, readProFixtureState } from "./state-fixture.js";

test("a killed process leaves recoverable activation proof and excludes competing processes", async (t) => {
    const dataDirectory = await mkdtemp(join(tmpdir(), "stash-pro-process-"));
    t.after(() => rm(dataDirectory, { recursive: true, force: true }));
    const moduleUrl = new URL(
        "../../src/services/pro/service.ts",
        import.meta.url,
    ).href;
    const script = `import { createProService } from ${JSON.stringify(moduleUrl)};
        const service = createProService({
            dataDirectory: process.argv[1],
            encryptionKey: () => ${JSON.stringify(proFixtureKey())},
            metadata: async () => ({isDocker:true,os:'linux',osVersion:'6.1',sourceVersion:'1',sourceCommit:'abc',postgresVersion:'18'}),
            fetch: async () => {process.stdout.write('started\\n'); return new Promise(() => {});}
        });
        await service.activate('abcde-fghij-klmno-pqrst-uvwxy');`;
    const child = spawn(
        process.execPath,
        [
            "--conditions=react-server",
            "--import",
            "tsx",
            "--input-type=module",
            "--eval",
            script,
            dataDirectory,
        ],
        {
            cwd: fileURLToPath(new URL("../../", import.meta.url)),
            stdio: ["ignore", "pipe", "pipe"],
            windowsHide: true,
        },
    );
    t.after(() => {
        if (child.exitCode === null) child.kill("SIGKILL");
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
    });
    await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
            () => reject(new Error("Child activation did not start")),
            5000,
        );
        child.once("error", reject);
        child.stdout.once("data", (chunk: Buffer) => {
            clearTimeout(timer);
            assert.equal(chunk.toString(), "started\n");
            resolve();
        });
        child.once("exit", () => {
            clearTimeout(timer);
            reject(new Error(`Child exited before activation: ${stderr}`));
        });
    });
    const before = await readProFixtureState(dataDirectory);
    assert.ok(before.pending);
    const pending = before.pending;
    const service = createProService({
        dataDirectory,
        encryptionKey: proFixtureKey,
        metadata: async () => ({
            isDocker: true,
            os: "linux",
            osVersion: "6.1",
            sourceVersion: "1",
            sourceCommit: "abc",
            postgresVersion: "18",
        }),
        fetch: async (_url, init) => {
            const sent = JSON.parse(String(init?.body));
            assert.equal(sent.credential, pending.credential);
            assert.equal(sent.activationProof, pending.activationProof);
            assert.equal(sent.fingerprint, before.identity.fingerprint);

            return new Response(
                JSON.stringify({
                    apiVersion: "1",
                    instanceId: "instance_0123456789",
                    entitlement: {
                        status: "active",
                        subscriptionStatus: "active",
                        features: [
                            "market_data",
                            "remote_backups",
                            "uptime_monitoring",
                        ],
                        checkedAt: "2026-10-28T00:00:00Z",
                    },
                }),
                { headers: { "content-type": "application/json" } },
            );
        },
    });
    await assert.rejects(
        service.activate("abcde-fghij-klmno-pqrst-uvwxy"),
        (error: unknown) => error instanceof ProError && error.code === "busy",
    );
    const exit = once(child, "exit");
    child.kill("SIGKILL");
    await exit;
    // Advance only the dead lock's filesystem clock past its documented stale period.
    const stale = new Date(Date.now() - 120_000);
    await utimes(join(dataDirectory, "pro", "state.json.lock"), stale, stale);
    assert.equal(
        (await service.activate("abcde-fghij-klmno-pqrst-uvwxy")).state,
        "active",
    );
    await service.close();
});
