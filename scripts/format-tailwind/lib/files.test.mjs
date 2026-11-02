/**
 * @file Tests for file discovery and ignore semantics.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { discoverFiles } from "./files.mjs";
import { relativePosix } from "./utils.mjs";

/** @type {string} */
let root;

/**
 * Write a fixture file, creating parent directories.
 *
 * @param {string} relative - Path relative to the fixture root.
 * @param {string} [contents] - File contents.
 */
const write = async (relative, contents = "export {};\n") => {
    const file = path.join(root, ...relative.split("/"));

    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, contents);
};

before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "format-tailwind-files-"));

    // Scope-level ignore file (like workers/.gitignore and .prettierignore).
    await write("scope/.gitignore", "*.log\nscratch/\n");
    await write("scope/.prettierignore", "**/generated\n");

    // Target contents.
    await write("scope/target/src/app.tsx");
    await write("scope/target/src/styles.css", ".a {}\n");
    await write("scope/target/src/readme.md", "# not formatted\n");
    await write("scope/target/src/generated/client.ts");
    await write("scope/target/scratch/tmp.ts");
    await write("scope/target/node_modules/pkg/index.js");
    await write("scope/target/dist/bundle.js");
    await write("scope/target/.next/server.js");
    await write("scope/target/.storybook/main.ts");
    await write("scope/target/worker-configuration.d.ts");
    await write("scope/target/vendor/lib.min.js");

    // Nested ignore file with a negation.
    await write("scope/target/legacy/.gitignore", "*.ts\n!keep.ts\n");
    await write("scope/target/legacy/drop.ts");
    await write("scope/target/legacy/keep.ts");

    // A symbolic link must never be followed (may be unsupported on some
    // Windows configurations; the test tolerates that).
    try {
        await fs.symlink(
            path.join(root, "scope", "target", "src"),
            path.join(root, "scope", "target", "linked"),
            "junction",
        );
    } catch {
        // Symlinks unavailable: the remaining assertions still apply.
    }
});

after(async () => {
    await fs.rm(root, { recursive: true, force: true });
});

describe("discoverFiles", () => {
    it("honours ignore files, defaults, extensions, and links", async () => {
        const { files, warnings } = await discoverFiles({
            scopeDirectory: path.join(root, "scope"),
            targetDirectory: path.join(root, "scope", "target"),
        });

        const relative = files.map((file) =>
            relativePosix(path.join(root, "scope", "target"), file),
        );

        assert.deepEqual(warnings, []);
        assert.deepEqual(relative, [
            ".storybook/main.ts",
            "legacy/keep.ts",
            "src/app.tsx",
            "src/styles.css",
        ]);
    });

    it("returns nothing (and no error) once aborted", async () => {
        const controller = new AbortController();

        controller.abort();

        const { files } = await discoverFiles({
            scopeDirectory: path.join(root, "scope"),
            targetDirectory: path.join(root, "scope", "target"),
            signal: controller.signal,
        });

        assert.deepEqual(files, []);
    });
});
