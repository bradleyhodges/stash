/**
 * @file Tests for condensing Biome's JSON report.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import { summariseBiomeReport } from "./biome.mjs";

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
