const { createHash } = require("node:crypto");
const path = require("node:path");

const severityOrder = { error: 0, warning: 1, info: 2, hint: 3 };

/** @typedef {{id: string, rule: string, severity: string, file: string|null, line: number|null, column: number|null, endLine: number|null, endColumn: number|null, message: string, advices: object[]}} Finding */

function compare(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}

function normalizePath(value, repoRoot) {
    if (value === null || value === undefined) return null;
    if (typeof value !== "string")
        throw new Error("Unsupported Biome location.path; expected a string.");
    return (
        path.isAbsolute(value) ? path.relative(repoRoot, value) : value
    ).replaceAll("\\", "/");
}

function position(value) {
    if (value === null || value === undefined || value === 0) return null;
    if (!Number.isSafeInteger(value) || value < 0)
        throw new Error("Unsupported Biome diagnostic position.");
    return value;
}

/** Validate the experimental reporter contract before treating a nonzero exit as findings. */
function buildReport(raw, { repoRoot, biomeVersion, scopes, exitCode }) {
    if (
        !raw ||
        !Array.isArray(raw.diagnostics) ||
        !raw.summary ||
        raw.command !== "check"
    )
        throw new Error(
            "Unsupported Biome JSON report. Check the installed reporter format.",
        );
    const summary = raw.summary;
    for (const key of [
        "errors",
        "warnings",
        "infos",
        "diagnosticsNotPrinted",
        "skipped",
    ]) {
        if (!Number.isSafeInteger(summary[key]) || summary[key] < 0)
            throw new Error(`Invalid Biome summary.${key}.`);
    }
    if (summary.diagnosticsNotPrinted !== 0)
        throw new Error(
            `Incomplete Biome report: ${summary.diagnosticsNotPrinted} diagnostics were omitted.`,
        );
    if (exitCode === 1 && summary.errors === 0)
        throw new Error("Biome failed without reported errors.");

    const bySeverity = { error: 0, warning: 0, info: 0, hint: 0 };
    const occurrences = new Map();
    const findings = raw.diagnostics.map((diagnostic) => {
        if (
            !diagnostic ||
            !Object.hasOwn(severityOrder, diagnostic.severity) ||
            typeof diagnostic.message !== "string" ||
            (diagnostic.category != null &&
                typeof diagnostic.category !== "string") ||
            !Array.isArray(diagnostic.advices)
        )
            throw new Error(
                "Unsupported Biome diagnostic format or fatal diagnostic.",
            );
        const location = diagnostic.location;
        if (location && !Object.hasOwn(location, "path"))
            throw new Error("Unsupported Biome location format.");
        const finding = {
            rule: diagnostic.category || "uncategorized",
            severity: diagnostic.severity,
            file: normalizePath(location?.path, repoRoot),
            line: position(location?.start?.line),
            column: position(location?.start?.column),
            endLine: position(location?.end?.line),
            endColumn: position(location?.end?.column),
            message: diagnostic.message,
            advices: diagnostic.advices,
        };
        const hash = createHash("sha256")
            .update(JSON.stringify(finding))
            .digest("hex")
            .slice(0, 16);
        const occurrence = (occurrences.get(hash) || 0) + 1;
        occurrences.set(hash, occurrence);
        bySeverity[finding.severity]++;
        return {
            id: occurrence === 1 ? hash : `${hash}-${occurrence}`,
            ...finding,
        };
    });
    if (
        bySeverity.error !== summary.errors ||
        bySeverity.warning !== summary.warnings ||
        bySeverity.info !== summary.infos
    )
        throw new Error(
            "Incomplete Biome report: diagnostic counts do not match the summary.",
        );
    findings.sort(
        (a, b) =>
            severityOrder[a.severity] - severityOrder[b.severity] ||
            compare(a.rule, b.rule) ||
            compare(a.file || "", b.file || "") ||
            (a.line || 0) - (b.line || 0) ||
            (a.column || 0) - (b.column || 0) ||
            compare(a.id, b.id),
    );

    const rules = new Map();
    const files = new Map();
    for (const finding of findings) {
        const rule = rules.get(finding.rule) || {
            rule: finding.rule,
            count: 0,
            errors: 0,
            files: new Set(),
        };
        rule.count++;
        if (finding.severity === "error") rule.errors++;
        if (finding.file) rule.files.add(finding.file);
        rules.set(finding.rule, rule);
        if (finding.file)
            files.set(finding.file, (files.get(finding.file) || 0) + 1);
    }
    return {
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        biomeVersion,
        scopes,
        biomeExitCode: exitCode,
        biomeSummary: summary,
        total: findings.length,
        bySeverity,
        rules: [...rules.values()]
            .map((group) => ({ ...group, files: group.files.size }))
            .sort(
                (a, b) =>
                    b.errors - a.errors ||
                    b.count - a.count ||
                    compare(a.rule, b.rule),
            ),
        files: [...files]
            .map(([file, count]) => ({ file, count }))
            .sort((a, b) => b.count - a.count || compare(a.file, b.file)),
        findings,
    };
}

/** Return a compact overview without loading thousands of diagnostics into the agent context. */
function summarize(report) {
    const { findings: _findings, files, ...summary } = report;
    return {
        ...summary,
        affectedFiles: files.length,
        topFiles: files.slice(0, 20),
    };
}

/** Query one saved snapshot; offsets refer to this filtered, deterministic ordering. */
function selectFindings(
    report,
    { rule, file, severity, id, limit = 20, offset = 0 },
) {
    const fileFilter = file
        ?.replaceAll("\\", "/")
        .replace(/^\.\//, "")
        .replace(/\/$/, "");
    const matches = report.findings.filter(
        (finding) =>
            (!rule ||
                finding.rule === rule ||
                finding.rule.split("/").at(-1) === rule) &&
            (!fileFilter ||
                finding.file === fileFilter ||
                finding.file?.startsWith(`${fileFilter}/`)) &&
            (!severity || finding.severity === severity) &&
            (!id || finding.id === id),
    );
    return {
        generatedAt: report.generatedAt,
        scopes: report.scopes,
        total: matches.length,
        offset,
        limit,
        nextOffset: offset + limit < matches.length ? offset + limit : null,
        findings: matches.slice(offset, offset + limit),
    };
}

module.exports = { buildReport, summarize, selectFindings };
