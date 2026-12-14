import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    statSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Git for Windows supplies a POSIX shell even when it is absent from PATH
const shell =
    process.platform === "win32"
        ? join(
              execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(),
              "../../../bin/sh.exe",
          )
        : "/bin/sh";

/** Exercise the real entrypoint without changing ownership or permissions outside the fixture. */
const runEntrypoint = (t, uid) => {
    const cwd = mkdtempSync(join(tmpdir(), "stash-entrypoint-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    for (const directory of ["data", "logs"]) mkdirSync(join(cwd, directory));

    // Isolate both mount points and simulate the container's UID transition without root access
    const source = readFileSync(
        new URL("./entrypoint.sh", import.meta.url),
        "utf8",
    )
        .replaceAll("/data", "./data")
        .replaceAll("/logs", "./logs");
    writeFileSync(
        join(cwd, "entrypoint.sh"),
        `#!/bin/sh
export PATH="$PWD:$PATH"
id() { echo "$FIXTURE_UID"; }
stat() { echo 0; }
chmod() { echo "chmod $*"; }
chown() { echo "chown $*"; }
mkdir() { echo "mask $(umask)"; command mkdir "$@"; }
${source}`,
    );
    writeFileSync(
        join(cwd, "gosu"),
        `#!/bin/sh
echo "gosu $1"
shift
export FIXTURE_UID=1000
exec sh "$@"
`,
        { mode: 0o755 },
    );

    const result = spawnSync(
        shell,
        ["entrypoint.sh", "printf", "%s", "started with arguments"],
        {
            cwd,
            encoding: "utf8",
            env: {
                PATH: process.env.PATH,
                FIXTURE_UID: String(uid),
            },
        },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /mask 0?077\r?\nstarted with arguments$/);
    for (const directory of ["application", "backups", "storage"]) {
        const path = join(cwd, "data", directory);
        assert.ok(existsSync(path));
        if (process.platform !== "win32")
            assert.equal(statSync(path).mode & 0o777, 0o700);
    }

    return result.stdout.trim().split(/\r?\n/);
};

test("root-owned mounts are made private before the entrypoint switches to node", (t) => {
    assert.deepEqual(runEntrypoint(t, 0).slice(0, -2), [
        "chmod 0700 ./data",
        "chown node:node ./data",
        "chmod 0700 ./logs",
        "chown node:node ./logs",
        "gosu node:node",
    ]);
});

test("an unprivileged entrypoint creates private directories without changing users", (t) => {
    assert.deepEqual(runEntrypoint(t, 1000).slice(0, -2), []);
});
