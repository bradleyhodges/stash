import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("startup builds outside the package cwd, including paths with spaces, into self-contained HTML", async () => {
    const directory = await mkdtemp(join(tmpdir(), "stash startup "));

    try {
        const result = spawnSync(
            process.execPath,
            [
                fileURLToPath(
                    new URL("../scripts/build-startup.mjs", import.meta.url),
                ),
                directory,
            ],
            { cwd: tmpdir(), encoding: "utf8", windowsHide: true },
        );

        assert.equal(result.status, 0, result.stdout + result.stderr);

        const { html, contentSecurityPolicy } = JSON.parse(
            await readFile(join(directory, "page.json"), "utf8"),
        );
        assert.equal(
            await readFile(join(directory, "index.html"), "utf8"),
            html,
        );
        assert.match(html, /<!doctype html>/i);
        assert.match(html, /<progress[^>]+value="0"/);
        assert.match(html, /id="task-migrations"/);
        assert.doesNotMatch(
            html,
            /(?:src|href)="(?:https?:|\/_next|\/startup\.js)/,
        );
        assert.doesNotMatch(html, /\sstyle="/);

        for (const tag of ["style", "script"]) {
            const source = html.match(
                new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`),
            )?.[1];
            assert.ok(source, `Missing inline ${tag}`);
            const hash = createHash("sha512").update(source).digest("base64");
            assert.ok(contentSecurityPolicy.includes(`'sha512-${hash}'`));
        }

        assert.doesNotMatch(contentSecurityPolicy, /unsafe-inline|unsafe-eval/);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
