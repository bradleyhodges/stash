const assert = require("node:assert/strict");
const { test } = require("node:test");
const { buildReport, selectFindings } = require("./report.cjs");

function rawReport() {
    return {
        command: "check",
        summary: {
            errors: 1,
            warnings: 0,
            infos: 0,
            diagnosticsNotPrinted: 0,
            skipped: 0,
        },
        diagnostics: [
            {
                category: "lint/suspicious/noDoubleEquals",
                severity: "error",
                message: "Use ===.",
                location: {
                    path: "apps\\web\\example.ts",
                    start: { line: 2, column: 4 },
                    end: { line: 2, column: 6 },
                },
                advices: [{ text: "Check the compared types." }],
            },
        ],
    };
}

const context = {
    repoRoot: process.cwd(),
    biomeVersion: "2.5.15",
    scopes: ["."],
    exitCode: 1,
};

test("rejects truncated, malformed, fatal, and inconsistent reports instead of implying completeness", () => {
    for (const mutate of [
        (raw) => {
            raw.summary.diagnosticsNotPrinted = 4;
        },
        (raw) => {
            raw.summary.errors = 2;
        },
        (raw) => {
            raw.summary.errors = 0;
            raw.diagnostics = [];
        },
        (raw) => {
            raw.diagnostics[0].severity = "fatal";
        },
        (raw) => {
            raw.diagnostics[0].message = [];
        },
        (raw) => {
            raw.diagnostics[0].location = { file: { name: "old-format.ts" } };
        },
        (raw) => {
            raw.diagnostics[0].location.start.line = -1;
        },
    ]) {
        const raw = rawReport();
        mutate(raw);
        assert.throws(() => buildReport(raw, context), /Biome/);
    }
});

test("normalizes Windows paths, preserves advice, and filters directories at path boundaries", () => {
    const report = buildReport(rawReport(), context);
    const finding = report.findings[0];
    assert.equal(finding.file, "apps/web/example.ts");
    assert.equal(finding.column, 4);
    assert.deepEqual(finding.advices, [{ text: "Check the compared types." }]);
    assert.equal(selectFindings(report, { file: "apps\\web" }).total, 1);
    assert.equal(selectFindings(report, { file: "apps/we" }).total, 0);
    assert.equal(
        selectFindings(report, { id: finding.id }).findings[0].message,
        "Use ===.",
    );
    assert.equal(selectFindings(report, { severity: "warning" }).total, 0);
});

test("retains global diagnostics and file-level diagnostics with unknown positions", () => {
    const raw = rawReport();
    raw.diagnostics[0].location = null;
    let report = buildReport(raw, context);
    assert.equal(report.findings[0].file, null);
    assert.equal(report.findings[0].line, null);
    raw.diagnostics[0].location = {
        path: "file.js",
        start: { line: 0, column: 0 },
        end: { line: 0, column: 0 },
    };
    report = buildReport(raw, context);
    assert.equal(report.findings[0].file, "file.js");
    assert.equal(report.findings[0].line, null);
});

test("duplicate diagnostics retain unique IDs without losing findings", () => {
    const raw = rawReport();
    raw.summary.errors = 2;
    raw.diagnostics.push(structuredClone(raw.diagnostics[0]));
    const report = buildReport(raw, context);
    assert.equal(report.total, 2);
    assert.equal(new Set(report.findings.map((finding) => finding.id)).size, 2);
});
