import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { prepareRelease } from "./index.mjs";

/** Exercise Git's normal commit path, including the repository's version hooks. */
const repository = (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "stash-release-test-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const git = (...args) =>
        execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
    const manifest = join(cwd, "package.json");
    const source =
        '{\n  "nested": { "version": "0.9.7" },\n  "version": "0.9.7",\n  "packageManager": "pnpm@12.23.0"\n}\n';
    git("init", "-b", "master");
    git("config", "user.name", "Release Test");
    git("config", "user.email", "release@localhost");
    git("config", "commit.gpgsign", "false");
    git("config", "core.hooksPath", ".git/hooks");
    git("config", "core.autocrlf", "false");
    writeFileSync(manifest, source);
    git("add", "package.json");
    git("commit", "-m", "chore: initialise fixture");

    const hook = (name, body) =>
        writeFileSync(
            join(cwd, ".git", "hooks", name),
            [
                process.platform === "win32"
                    ? "#!/usr/bin/node"
                    : "#!/usr/bin/env node",
                body,
            ].join("\n"),
            { mode: 0o755 },
        );
    const bump = fileURLToPath(new URL("../bump-version.mjs", import.meta.url));
    for (const [name, argument] of [
        ["commit-msg", "process.argv[2]"],
        ["post-commit", '"--post-commit"'],
    ])
        hook(
            name,
            `require("node:child_process").execFileSync(process.execPath, [${JSON.stringify(bump)}, ${argument}], {stdio: "inherit"});`,
        );
    return { cwd, manifest, source, git, hook };
};

test("patch reuses HEAD; minor and major commit only the root version and build from the new HEAD", async (t) => {
    const { cwd, manifest, source, git } = repository(t);
    writeFileSync(join(cwd, "unrelated"), "already staged");
    git("add", "unrelated");

    const initial = git("rev-parse", "HEAD");
    const patch = await prepareRelease("patch", cwd);
    assert.equal(patch.version, "0.9.7");
    assert.equal(patch.commit, initial.slice(0, 8));
    assert.equal(git("rev-parse", "HEAD"), initial);
    assert.equal(readFileSync(manifest, "utf8"), source);

    for (const [type, version, subject, tag] of [
        ["minor", "0.10.0", "release: prepare v0.10.0", "alpha"],
        ["major", "1.0.0", "release(major): prepare v1.0.0", "stable"],
    ]) {
        const parent = git("rev-parse", "HEAD");
        const release = await prepareRelease(type, cwd);
        assert.equal(release.version, version);
        assert.equal(release.tag, tag);
        assert.equal(release.commit, git("rev-parse", "HEAD").slice(0, 8));
        assert.equal(git("rev-parse", "HEAD^"), parent);
        assert.equal(git("log", "-1", "--format=%s"), subject);
        assert.equal(
            git("diff", "--name-only", "HEAD^", "HEAD"),
            "package.json",
        );
        assert.equal(git("diff", "--cached", "--name-only"), "unrelated");
        const expected = source.replace(
            '\n  "version": "0.9.7"',
            `\n  "version": "${version}"`,
        );
        assert.equal(git("show", "HEAD:package.json"), expected.trimEnd());
        assert.equal(readFileSync(manifest, "utf8"), expected);
    }
});

test("a rejected release commit restores the manifest and leaves the index and HEAD intact", async (t) => {
    const { cwd, manifest, source, git, hook } = repository(t);
    const head = git("rev-parse", "HEAD");
    hook("commit-msg", "process.exit(1);");
    await assert.rejects(prepareRelease("minor", cwd));
    assert.equal(readFileSync(manifest, "utf8"), source);
    assert.equal(git("rev-parse", "HEAD"), head);
    assert.equal(git("status", "--porcelain"), "");
});

test("an unsupported release branch or an edited manifest stops before writing a version", async (t) => {
    const { cwd, manifest, source, git } = repository(t);
    const head = git("rev-parse", "HEAD");
    git("switch", "-c", "feature");
    await assert.rejects(
        prepareRelease("major", cwd),
        /Cannot determine the app tag/,
    );
    assert.equal(readFileSync(manifest, "utf8"), source);
    const edited = source.replace("nested", "edited");
    writeFileSync(manifest, edited);
    await assert.rejects(
        prepareRelease("minor", cwd),
        /package.json has uncommitted changes/,
    );
    assert.equal(readFileSync(manifest, "utf8"), edited);
    assert.equal(git("rev-parse", "HEAD"), head);
});
