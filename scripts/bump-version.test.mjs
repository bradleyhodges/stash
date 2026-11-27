import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./bump-version.mjs", import.meta.url));

test("ordinary Git commits record one bump and preserve partial staging", (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "stash-version-test-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));

    const env = Object.fromEntries(
        Object.entries(process.env).filter(
            ([name]) =>
                !name.startsWith("GIT_") && name !== "SKIP_VERSION_BUMP",
        ),
    );
    const git = (...args) =>
        execFileSync("git", args, {
            cwd,
            env,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
        }).trim();
    const write = (file, value) => writeFileSync(join(cwd, file), value);
    const manifest = (version, extra = {}) =>
        JSON.stringify({ version, ...extra }, null, 2);
    const versionAt = (revision) =>
        JSON.parse(git("show", `${revision}:package.json`)).version;

    git("init", "-b", "master");
    git("config", "user.name", "Version Test");
    git("config", "user.email", "test@localhost");
    git("config", "commit.gpgsign", "false");
    git("config", "core.hooksPath", ".git/hooks");
    write("package.json", manifest("1.2.3"));
    write("record", "initial");
    git("add", ".");
    git("commit", "-m", "chore: initialise fixture");

    // Use native entry points so Git exercises its real commit and temporary index lifecycle.
    const shebang =
        process.platform === "win32"
            ? "#!/usr/bin/node"
            : "#!/usr/bin/env node";
    for (const [name, argument] of [
        ["commit-msg", "process.argv[2]"],
        ["post-commit", '"--post-commit"'],
    ]) {
        writeFileSync(
            join(cwd, ".git", "hooks", name),
            [
                shebang,
                `require("node:child_process").execFileSync(process.execPath, [${JSON.stringify(script)}, ${argument}], {stdio:"inherit"});`,
            ].join("\n"),
            { mode: 0o755 },
        );
    }

    write("record", "edited");
    git("commit", "-am", "fix(core): correct record");
    assert.equal(versionAt("HEAD"), "1.2.4");
    assert.equal(git("status", "--porcelain"), "");

    // A path-limited commit must leave unrelated staged and unstaged fields where they were.
    write("package.json", manifest("1.2.4", { staged: true }));
    git("add", "package.json");
    write("package.json", manifest("1.2.4", { staged: true, working: true }));
    write("record", "updated");
    git(
        "commit",
        "--only",
        "-m",
        "fix(core)!: replace the record format",
        "--",
        "record",
    );
    assert.deepEqual(JSON.parse(git("show", "HEAD:package.json")), {
        version: "2.0.0",
    });
    assert.deepEqual(JSON.parse(git("show", ":package.json")), {
        version: "2.0.0",
        staged: true,
    });
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, "package.json"))), {
        version: "2.0.0",
        staged: true,
        working: true,
    });

    git("commit", "-m", "docs: record staged field");
    assert.equal(versionAt("HEAD"), "2.0.1");
    git("commit", "--amend", "-m", "docs: clarify staged field");
    assert.equal(versionAt("HEAD"), "2.0.1");
    assert.equal(git("rev-list", "--count", "HEAD"), "4");
});
