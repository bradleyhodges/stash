import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runtimeCommands } from "./core-supervisor.mjs";
import { recordDiagnostics, releaseEnvironment } from "./diagnostics.mjs";

test("only matching release code admits the packaged projects", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-image-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const env = {
        NODE_ENV: "production",
        APP_COMMIT: "a".repeat(40),
        STASH_SENTRY_APP_DSN: `https://${"b".repeat(32)}@o1.ingest.us.sentry.io/1`,
        STASH_SENTRY_CORE_DSN: `https://${"c".repeat(32)}@o1.ingest.us.sentry.io/2`,
        SENTRY_AUTH_TOKEN: "private-token",
    };

    // Even an explicit override cannot enable a plain Docker build
    const local = await releaseEnvironment(root, {
        ...env,
        STASH_DIAGNOSTICS_REVISION: env.APP_COMMIT,
    });
    assert.equal(local.STASH_SENTRY_APP_DSN, undefined);
    assert.equal(local.STASH_SENTRY_CORE_DSN, undefined);
    assert.equal(local.STASH_DIAGNOSTICS_REVISION, undefined);

    for (const folder of [
        "apps/server/dist",
        "apps/web/.next/server",
        "apps/web/.next/static",
        "docker",
    ]) {
        await mkdir(join(root, folder), { recursive: true });
        await writeFile(join(root, folder, "index.js"), "release");
    }
    await writeFile(join(root, "apps/web/server.js"), "server");
    await recordDiagnostics(root, env);
    assert.doesNotMatch(
        await readFile(join(root, ".stash-diagnostics.json"), "utf8"),
        /private-token/,
    );

    const [core, web] = runtimeCommands(await releaseEnvironment(root, env));
    assert.equal(core.env.STASH_DIAGNOSTICS_REVISION, env.APP_COMMIT);
    assert.equal(core.env.STASH_SENTRY_CORE_DSN, env.STASH_SENTRY_CORE_DSN);
    assert.equal(web.env.STASH_SENTRY_APP_DSN, env.STASH_SENTRY_APP_DSN);
    assert.equal(web.env.STASH_SENTRY_CORE_DSN, undefined);
    assert.equal(core.env.SENTRY_AUTH_TOKEN, undefined);
    assert.equal(web.env.SENTRY_AUTH_TOKEN, undefined);
    assert.equal(
        (await releaseEnvironment(root, { ...env, APP_COMMIT: "d".repeat(40) }))
            .STASH_SENTRY_APP_DSN,
        undefined,
    );

    // Rebuilds, mounted changes and broken bundles should boot quietly without reports
    for (const path of [
        "apps/server/dist/index.js",
        "apps/web/.next/static/index.js",
        "apps/web/.next/server/index.js",
    ]) {
        await writeFile(join(root, path), "custom");
        assert.equal(
            (await releaseEnvironment(root, env)).STASH_DIAGNOSTICS_REVISION,
            undefined,
        );
        await writeFile(join(root, path), "release");
    }
    await writeFile(join(root, "apps/server/dist/plugin.js"), "custom");
    assert.equal(
        (await releaseEnvironment(root, env)).STASH_DIAGNOSTICS_REVISION,
        undefined,
    );
    await rm(join(root, "apps/server/dist/plugin.js"));
    await rm(join(root, "apps/web/server.js"));
    assert.equal(
        (await releaseEnvironment(root, env)).STASH_DIAGNOSTICS_REVISION,
        undefined,
    );
});
