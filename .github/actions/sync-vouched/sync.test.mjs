import assert from "node:assert/strict";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { mergeVouches, syncVouches } from "./sync.mjs";

const heldHeader = "# Held local decisions.\n";
const upstream = (source, text) => ({ source, text });

test("labels inherited records and omits case-insensitive conflicts", () => {
    const lists = [
        upstream(
            "org/first",
            "needs-vouch\n-ExampleBot\n-alice not constructive\n",
        ),
        upstream(
            "org/second",
            "GitHub:examplebot\n-ALICE\ndependabot[bot]\nother-platform:non-github\n",
        ),
    ];
    const result = mergeVouches(
        "# Keep this comment.\nlocal-user\n",
        heldHeader,
        lists,
    );

    assert.equal(
        result.active,
        "# Keep this comment.\n-alice [org/first, org/second] not constructive\ndependabot[bot] [org/second]\nlocal-user\nneeds-vouch [org/first]\n",
    );
    assert.deepEqual(result.counts, { vouched: 2, denounced: 1, conflicts: 1 });
    assert.deepEqual(mergeVouches(result.active, result.held, lists), result);
    assert.equal(
        mergeVouches(result.active, result.held, []).active,
        "# Keep this comment.\nlocal-user\n",
    );
});

test("withholds a local decision, then restores it when the conflict clears", () => {
    const local = "# Header\n-Local-User original reason\n";
    const lists = [upstream("org/source", "github:local-user\n")];
    const conflict = mergeVouches(local, heldHeader, lists);

    assert.equal(conflict.active, "# Header\n");
    assert.equal(
        conflict.held,
        "# Held local decisions.\n-Local-User original reason\n",
    );
    assert.deepEqual(
        mergeVouches(conflict.active, conflict.held, lists),
        conflict,
    );
    assert.equal(
        mergeVouches(conflict.active, conflict.held, []).active,
        local,
    );

    const updated = mergeVouches(
        "# Header\nlocal-user manually vouched\n",
        conflict.held,
        lists,
    );
    assert.equal(updated.active, "# Header\nlocal-user manually vouched\n");
    assert.equal(updated.held, heldHeader);
});

test("a failed fetch or malformed list leaves both files untouched", async () => {
    const dir = await mkdtemp(join(tmpdir(), "stash-vouch-test-"));
    const activePath = join(dir, "active.td");
    const heldPath = join(dir, "held.td");
    const active = "# Header\nlocal-user\n";
    try {
        await writeFile(activePath, active);
        await writeFile(heldPath, heldHeader);

        await assert.rejects(
            syncVouches(activePath, heldPath, async (source) => {
                if (source === "mitchellh/vouch")
                    throw new Error("unavailable");

                return "would-be-imported\n";
            }),
            /unavailable/,
        );
        await assert.rejects(
            syncVouches(activePath, heldPath, async () => "<html>"),
            /Invalid Trustdown entry/,
        );
        assert.equal(await readFile(activePath, "utf8"), active);
        assert.equal(await readFile(heldPath, "utf8"), heldHeader);
    } finally {
        await Promise.all(
            [activePath, heldPath].map((path) =>
                unlink(path).catch((error) => {
                    if (error.code !== "ENOENT") throw error;
                }),
            ),
        );
        await rmdir(dir);
    }
});
