import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { build } from "esbuild";

import { proFixtureKey } from "./state-fixture.js";

test("compiled Pro service activates and reloads durable status under plain Node", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-bundle-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const artifact = join(directory, "pro.mjs");
    await build({
        entryPoints: [
            fileURLToPath(
                new URL("../../src/services/pro/service.ts", import.meta.url),
            ),
        ],
        outfile: artifact,
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node22",
        conditions: ["react-server"],
        banner: {
            js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
        },
    });
    const script = `import { createProService } from ${JSON.stringify(pathToFileURL(artifact).href)};
        const options = {
            dataDirectory: process.argv[1],
            encryptionKey: () => ${JSON.stringify(proFixtureKey())},
            metadata: async () => ({isDocker:false,os:'test',osVersion:'1',sourceVersion:'1',sourceCommit:'abc',postgresVersion:'18'}),
            fetch: async () => new Response(JSON.stringify({apiVersion:'1',instanceId:'instance_0123456789',entitlement:{status:'active',subscriptionStatus:'active',features:['market_data','remote_backups','uptime_monitoring'],checkedAt:'2026-10-28T00:00:00Z'}}),{headers:{'content-type':'application/json'}})
        };
        const service = createProService(options);
        await service.activate('abcde-fghij-klmno-pqrst-uvwxy'); await service.close();
        const restarted = createProService(options);
        if ((await restarted.getStatus()).state !== 'active') throw new Error('Saved status missing');
        await restarted.close(); process.stdout.write('ready');`;
    const { stdout, stderr } = await promisify(execFile)(
        process.execPath,
        ["--input-type=module", "--eval", script, directory],
        { timeout: 5000, windowsHide: true },
    );
    assert.equal(stdout, "ready");
    assert.equal(stderr, "");
});
