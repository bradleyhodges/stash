import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { prepareSourceMaps } from "./sourcemaps.mjs";

test("release uploads full source maps before packaging the matching debug IDs", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-maps-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const web = join(root, ".next");
    const core = join(root, "dist");
    const server = join(web, "server");
    const browser = join(web, "static");
    const packaged = join(web, "standalone/apps/web/.next/server");
    const revision = "c".repeat(40);

    for (const directory of [server, browser, core, packaged]) {
        await mkdir(directory, { recursive: true });
        await writeFile(
            join(directory, "index.js"),
            directory === packaged ? "original" : "injected",
        );
    }
    await writeFile(join(browser, "index.js.map"), "private source");
    const calls = [];
    await prepareSourceMaps(web, core, revision, (project, args) =>
        calls.push([project, ...args]),
    );
    const expected = [];
    for (const [project, directory] of [
        ["stash-core", core],
        ["stash-app", server],
        ["stash-app", browser],
    ]) {
        expected.push([project, "sourcemap", "inject", directory]);
        expected.push([
            project,
            "sourcemap",
            "upload",
            directory,
            "--release",
            `${project}@${revision}`,
        ]);
    }
    assert.deepEqual(calls, expected);
    assert.equal(
        await readFile(join(packaged, "index.js"), "utf8"),
        "injected",
    );
    await assert.rejects(readFile(join(browser, "index.js.map")), {
        code: "ENOENT",
    });
    await assert.rejects(
        prepareSourceMaps(web, core, revision, () => {
            throw new Error("upload failed");
        }),
        /upload failed/,
    );
});
