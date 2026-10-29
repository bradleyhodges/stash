/**
 * @file Tests for condensing Biome's JSON report.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { planBiomeRuns, summariseBiomeReport } from "./biome.mjs";

const root = path.resolve("/repo");

/**
 * Build a diagnostic in Biome's JSON reporter shape.
 *
 * @param {string} severity - Severity.
 * @param {string} category - Rule category.
 * @param {string} file - File path as Biome reports it.
 * @param {number} [line] - Start line.
 * @returns {object} The diagnostic.
 */
const diagnostic = (severity, category, file, line = 3) => ({
    severity,
    category,
    message: `${category} message`,
    advices: [],
    location: {
        path: file,
        start: { line, column: 5 },
        end: { line, column: 9 },
    },
});

describe("summariseBiomeReport", () => {
    it("counts, groups, and normalises diagnostics", () => {
        const summary = summariseBiomeReport(
            {
                command: "check",
                summary: {
                    changed: 4,
                    unchanged: 10,
                    errors: 1,
                    warnings: 3,
                    infos: 1,
                    skipped: 0,
                },
                diagnostics: [
                    diagnostic(
                        "error",
                        "lint/suspicious/noDebugger",
                        "apps/web/a.ts",
                    ),
                    diagnostic(
                        "warning",
                        "lint/a11y/noSvgWithoutTitle",
                        path.join(root, "apps", "web", "b.tsx"),
                    ),
                    diagnostic(
                        "warning",
                        "lint/a11y/noSvgWithoutTitle",
                        "apps/web/c.tsx",
                    ),
                    diagnostic(
                        "warning",
                        "lint/suspicious/noArrayIndexKey",
                        "apps/web/d.tsx",
                    ),
                    {
                        ...diagnostic("info", "parse", "apps/web/broken.ts", 0),
                        message: "Skipped file with syntax errors",
                    },
                ],
            },
            root,
        );

        assert.equal(summary.changed, 4);
        assert.equal(summary.errors, 1);
        assert.equal(summary.warnings, 3);
        assert.equal(summary.errorDiagnostics[0]?.file, "apps/web/a.ts");
        assert.equal(summary.errorDiagnostics[0]?.line, 3);
        assert.equal(summary.warningDiagnostics[0]?.file, "apps/web/b.tsx");
        assert.deepEqual(summary.warningRules, [
            { rule: "lint/a11y/noSvgWithoutTitle", count: 2 },
            { rule: "lint/suspicious/noArrayIndexKey", count: 1 },
        ]);
        assert.deepEqual(summary.parseSkipped, ["apps/web/broken.ts"]);
    });

    it("rejects reports with an unexpected shape", () => {
        assert.throws(
            () => summariseBiomeReport({}, root),
            /Unexpected Biome report/,
        );
        assert.throws(
            () =>
                summariseBiomeReport(
                    { summary: { errors: -1, warnings: 0 }, diagnostics: [] },
                    root,
                ),
            /summary\.errors/,
        );
    });
});

describe("planBiomeRuns", () => {
    /** @type {string} */
    let fixture;

    before(async () => {
        fixture = await fs.mkdtemp(
            path.join(os.tmpdir(), "format-tailwind-biome-"),
        );

        const write = async (relative, contents = "{}") => {
            const file = path.join(fixture, ...relative.split("/"));

            await fs.mkdir(path.dirname(file), { recursive: true });
            await fs.writeFile(file, contents);
        };

        await write("biome.json");
        await write("package.json");
        await write("apps/web/a.ts", "");
        await write("workers/plain/src/a.ts", "");
        await write("workers/standalone/biome.json", '{ "linter": {} }');
        await write("workers/standalone/src/a.ts", "");
        await write(
            "workers/child/biome.jsonc",
            '// nested\n{ "root": false }',
        );
        await write("workers/node_modules/pkg/biome.json");
    });

    after(async () => {
        await fs.rm(fixture, { recursive: true, force: true });
    });

    it("runs standalone projects separately and excludes them from the root run", async () => {
        const runs = await planBiomeRuns(fixture, ["."]);

        assert.deepEqual(
            runs.map((run) => [run.label, run.paths]),
            [
                [
                    ".",
                    [
                        "apps",
                        "biome.json",
                        "package.json",
                        "workers/child",
                        "workers/plain",
                    ],
                ],
                ["workers/standalone", ["."]],
            ],
        );
        assert.equal(runs[1]?.cwd, path.join(fixture, "workers", "standalone"));
    });

    it("leaves narrowed paths without nested projects untouched", async () => {
        const runs = await planBiomeRuns(fixture, ["apps/web"]);

        assert.deepEqual(
            runs.map((run) => [run.label, run.paths]),
            [[".", ["apps/web"]]],
        );
    });

    it("runs a selected standalone project on its own", async () => {
        const runs = await planBiomeRuns(fixture, ["workers/standalone"]);

        assert.deepEqual(
            runs.map((run) => run.label),
            ["workers/standalone"],
        );
    });
});
