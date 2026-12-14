import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { releaseNotesFileSchema } from "../../packages/shared/src/release-notes.ts";
import { publishReleaseImage, STASH_IMAGE } from "./docker.mjs";
import { generateNotes, readReleaseNotes } from "./notes.mjs";

const draft = {
    $schema: "./schema.json",
    version: "0.9.0",
    published: false,
    changes: [{ type: "fix", text: "Keep the selected payee" }],
};
const path = "release-notes/0.9.0.json";

/** Use a local remote so tests can inspect stable while the runner builds the image. */
const checkout = (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "stash-release-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const git = (...args) =>
        execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

    git("init", "-q", "-b", "stable");
    git("config", "user.name", "Release Test");
    git("config", "user.email", "release@example.com");
    git("config", "commit.gpgsign", "false");
    git("config", "core.autocrlf", "false");
    git("init", "-q", "--bare", "origin.git");
    git("remote", "add", "origin", "./origin.git");
    mkdirSync(join(cwd, "release-notes"));
    writeFileSync(
        join(cwd, "package.json"),
        JSON.stringify({ version: draft.version }),
    );
    writeFileSync(join(cwd, path), JSON.stringify(draft));
    git("add", "package.json", path);
    git("commit", "-qm", "Draft");
    git("push", "-q", "origin", "stable");

    const context = {
        cwd,
        nextRelease: { version: draft.version, gitTag: "v0.9.0" },
        options: { dryRun: false },
        logger: { log() {} },
    };
    const stable = () =>
        JSON.parse(git("--git-dir=origin.git", "show", `stable:${path}`));
    return { context, git, stable };
};

test("the release renderer rejects a draft before writing assets and exports published notes", (t) => {
    const cwd = mkdtempSync(join(tmpdir(), "stash-render-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    mkdirSync(join(cwd, "release-notes"));
    const output = join(cwd, "assets");
    const render = () =>
        spawnSync(
            process.execPath,
            [
                join(
                    import.meta.dirname,
                    "../../.github/scripts/render-release-notes.mjs",
                ),
            ],
            {
                cwd,
                encoding: "utf8",
                env: {
                    ...process.env,
                    GITHUB_OUTPUT: join(cwd, "github-output"),
                    RELEASE_TAG: "v0.9.0",
                    RELEASE_NOTES_OUT_DIR: output,
                },
            },
        );

    // Drafts cannot create release assets or signal success to the next workflow step
    writeFileSync(join(cwd, path), JSON.stringify(draft));
    const blocked = render();
    assert.equal(blocked.status, 1);
    assert.match(
        blocked.stderr,
        /Cannot publish draft release notes for v0\.9\.0/,
    );
    assert.equal(existsSync(output), false);
    assert.equal(existsSync(join(cwd, "github-output")), false);

    const published = { ...draft, published: true, date: "2026-12-09" };
    writeFileSync(join(cwd, path), JSON.stringify(published));
    const success = render();
    assert.equal(success.status, 0, success.stderr);
    assert.match(
        readFileSync(join(output, "release_notes.md"), "utf8"),
        /Keep the selected payee/,
    );
    assert.deepEqual(
        JSON.parse(readFileSync(join(output, "release-notes.json"), "utf8")),
        published,
    );
});

test("the original alpha retains its date without rewriting the archived JSON", () => {
    const { file, json } = readReleaseNotes(
        "v0.8.2",
        join(import.meta.dirname, "../.."),
    );
    assert.equal(file.published, true);
    assert.equal(file.date, "2026-12-09");
    assert.equal(JSON.parse(json).published, undefined);
});

test("drafts forbid dates and published notes require a date and changes", () => {
    const dated = { ...draft, date: "2026-12-09" };
    const published = { ...dated, published: true };
    for (const file of [draft, { ...draft, changes: [] }, published])
        releaseNotesFileSchema.parse(file);

    for (const file of [
        dated,
        { ...draft, published: undefined },
        { ...draft, published: "false" },
        { ...draft, published: true },
        { ...published, date: "09/12/2026" },
        { ...published, changes: [] },
    ])
        assert.equal(releaseNotesFileSchema.safeParse(file).success, false);
});

test("a preview leaves the draft alone and an empty draft cannot ship", (t) => {
    const { context, git } = checkout(t);
    context.options.dryRun = true;
    assert.match(generateNotes({}, context), /Keep the selected payee/);
    assert.equal(git("status", "--short", "--", path), "");

    writeFileSync(
        join(context.cwd, path),
        JSON.stringify({ ...draft, changes: [] }),
    );
    assert.throws(() => generateNotes({}, context), /at least one change/);
});

test("the image and stable share a dated revision only after both pushes", (t) => {
    const { context, git, stable } = checkout(t);
    const calls = [];
    t.mock.timers.enable({
        apis: ["Date"],
        now: Date.parse("2026-12-09T23:59:00Z"),
    });
    const date = "2026-12-09";
    const expected = { ...draft, published: true, date };
    publishReleaseImage(context, (...args) => {
        calls.push(args);
        assert.deepEqual(stable(), draft);
        assert.deepEqual(
            readReleaseNotes("v0.9.0", context.cwd).file,
            expected,
        );
    });

    const revision = git("--git-dir=origin.git", "rev-parse", "stable");
    assert.equal(calls[0][0], "build");
    assert.ok(calls[0].includes(`APP_COMMIT=${revision}`));
    assert.ok(calls[0].includes(`APP_BUILD_DATE=${date}`));
    assert.deepEqual(calls.slice(1), [
        ["push", `${STASH_IMAGE}:v0.9.0`],
        ["push", `${STASH_IMAGE}:alpha`],
    ]);
    assert.deepEqual(stable(), expected);

    // A retry after a tag failure must reuse the published notes
    t.mock.timers.tick(86_400_000);
    publishReleaseImage(context, () => {});
    assert.equal(git("rev-parse", "HEAD"), revision);
    assert.deepEqual(
        JSON.parse(readFileSync(join(context.cwd, path), "utf8")),
        expected,
    );
});

for (const [step, label] of [
    "build",
    "version push",
    "channel push",
].entries()) {
    test(`a failed ${label} keeps the remote notes undated`, (t) => {
        const { context, stable } = checkout(t);
        let call = 0;
        assert.throws(
            () =>
                publishReleaseImage(context, () => {
                    if (call++ === step) throw new Error("Docker failed");
                }),
            /Docker failed/,
        );
        assert.deepEqual(stable(), draft);
    });
}
