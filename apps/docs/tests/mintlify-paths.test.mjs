import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const require = createRequire(import.meta.url);

test("Mintlify resolves nested links and reports a missing page", (t) => {
    const fixture = mkdtempDisposableSync(
        join(tmpdir(), "stash-mintlify-paths-"),
    );
    t.after(fixture.remove);

    const existing = "features/budgeting/priorities";
    const missing = "features/budgeting/missing";
    const config = {
        theme: "mint",
        name: "Docs fixture",
        colors: { primary: "#114DF7" },
        navigation: {
            groups: [{ group: "Guide", pages: ["index", existing] }],
        },
    };
    writeFileSync(join(fixture.path, "docs.json"), JSON.stringify(config));
    mkdirSync(join(fixture.path, "features", "budgeting"), { recursive: true });
    writeFileSync(
        join(fixture.path, `${existing}.mdx`),
        "---\ntitle: Budgeting priorities\n---\nNested page.\n",
    );
    writeFileSync(
        join(fixture.path, "index.mdx"),
        `---\ntitle: Introduction\n---\n[Valid](/${existing}) [Missing](/${missing})\n`,
    );

    const result = spawnSync(
        process.execPath,
        [require.resolve("mint"), "broken-links"],
        {
            cwd: fixture.path,
            encoding: "utf8",
            env: { ...process.env, CI: "true" },
        },
    );
    assert.ifError(result.error);

    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.status, 1, output);
    assert.ok(output.includes(`/${missing}`), output);
    assert.ok(!output.includes(`/${existing}`), output);
});
