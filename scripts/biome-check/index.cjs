#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildReport, selectFindings, summarize } = require("./report.cjs");

const repoRoot = path.resolve(__dirname, "../..");
const reportPath = path.join(repoRoot, "docs/biome/latest.json");
const help = `Usage:
  pnpm lint:biome [scan] [--check] [paths...]
  pnpm lint:biome summary
  pnpm lint:biome list [--rule NAME] [--file PATH] [--severity LEVEL]
                       [--id ID] [--limit 1..100] [--offset N]

Scan writes a complete snapshot to docs/biome/latest.json without editing source.
Paths are relative to the repository root; the default is the whole repository.
Summary and list read the saved snapshot without rerunning Biome and emit JSON.
List defaults to 20 findings, ordered by severity, rule, file, and position.
--rule accepts a full category or rule name; --file matches a file or directory.
Severity: error, warning, info, hint. Use nextOffset to read the next page.
Exit codes: 0 = report/query succeeded; 1 = --check found errors;
            2 = invalid arguments, execution failure, or unusable report.
`;

/** Parse a deliberately read-only interface; never forward arbitrary CLI flags. */
function parseArgs(args) {
    if (args[0] === "--") args = args.slice(1);
    const options = {
        command: "scan",
        paths: [],
        check: false,
        limit: 20,
        offset: 0,
    };
    if (["scan", "list", "summary"].includes(args[0])) {
        options.command = args[0];
        args = args.slice(1);
    }
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--help" || arg === "-h") return { command: "help" };
        if (arg === "--") continue;
        if (options.command === "scan" && arg === "--check") {
            options.check = true;
        } else if (
            options.command === "list" &&
            [
                "--rule",
                "--file",
                "--severity",
                "--id",
                "--limit",
                "--offset",
            ].includes(arg)
        ) {
            const value = args[++i];
            if (!value || value.startsWith("--"))
                throw new Error(`${arg} requires a value.`);
            const key = arg.slice(2);
            if (key === "limit" || key === "offset") {
                if (
                    !/^\d+$/.test(value) ||
                    !Number.isSafeInteger(Number(value))
                )
                    throw new Error(`${arg} requires a non-negative integer.`);
                options[key] = Number(value);
            } else {
                options[key] = value;
            }
        } else if (options.command === "scan" && !arg.startsWith("-")) {
            const absolute = path.resolve(repoRoot, arg);
            const relative = path.relative(repoRoot, absolute);
            if (
                relative === ".." ||
                relative.startsWith(`..${path.sep}`) ||
                path.isAbsolute(relative)
            )
                throw new Error("Scan paths must be inside the repository.");
            options.paths.push(relative.replaceAll("\\", "/") || ".");
        } else {
            throw new Error(
                `Unknown argument: ${arg}. Use --help for supported options.`,
            );
        }
    }
    if (options.limit < 1 || options.limit > 100)
        throw new Error("--limit must be between 1 and 100.");
    if (
        options.severity &&
        !["error", "warning", "info", "hint"].includes(options.severity)
    )
        throw new Error("--severity must be error, warning, info, or hint.");
    if (!options.paths.length) options.paths = ["."];
    return options;
}

/** Publish only fully validated reports; interrupted runs leave the previous snapshot intact. */
function saveReport(report) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    const temporary = `${reportPath}.${randomUUID()}.tmp`;
    try {
        fs.writeFileSync(temporary, `${JSON.stringify(report)}\n`, {
            flag: "wx",
        });
        fs.renameSync(temporary, reportPath);
    } finally {
        fs.rmSync(temporary, { force: true });
    }
}

function readReport() {
    if (!fs.existsSync(reportPath))
        throw new Error("No saved report. Run pnpm lint:biome first.");
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    if (report.schemaVersion !== 1 || !Array.isArray(report.findings))
        throw new Error(
            "Unsupported saved report. Run pnpm lint:biome to regenerate it.",
        );
    return report;
}

/** Run the installed Biome launcher directly, avoiding shell quoting and pnpm startup work. */
function scan(options) {
    const launcher = require.resolve("@biomejs/biome/bin/biome");
    const biomeVersion = require("@biomejs/biome/package.json").version;
    const temporary = fs.mkdtempSync(
        path.join(os.tmpdir(), "stash-biome-report-"),
    );
    const rawPath = path.join(temporary, "report.json");
    try {
        console.log(
            `Checking ${options.paths.join(", ")} with Biome ${biomeVersion}...`,
        );
        const result = spawnSync(
            process.execPath,
            [
                launcher,
                "check",
                "--config-path",
                path.join(repoRoot, "biome.json"),
                "--max-diagnostics=none",
                "--colors=off",
                "--reporter=json",
                `--reporter-file=${rawPath}`,
                ...options.paths.map((scope) => path.resolve(repoRoot, scope)),
            ],
            {
                cwd: repoRoot,
                encoding: "utf8",
                windowsHide: true,
                timeout: 120_000,
                maxBuffer: 8 * 1024 * 1024,
            },
        );
        let report;
        try {
            if (result.error) throw result.error;
            if (result.signal || ![0, 1].includes(result.status))
                throw new Error(
                    `Biome exited with ${result.signal || result.status}.`,
                );
            if (!fs.existsSync(rawPath))
                throw new Error("Biome did not produce a JSON report.");
            const raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
            report = buildReport(raw, {
                repoRoot,
                biomeVersion,
                scopes: options.paths,
                exitCode: result.status,
            });
        } catch (error) {
            const details = [result.stderr, result.stdout]
                .filter(Boolean)
                .join("\n")
                .trim();
            throw new Error(
                `${error.message}${details ? `\n${details}` : ""}\nThe previous snapshot, if any, was not replaced.`,
            );
        }
        saveReport(report);
        console.log(
            `${report.total} findings: ${report.bySeverity.error} errors, ${report.bySeverity.warning} warnings, ${report.bySeverity.info} infos, ${report.bySeverity.hint} hints.`,
        );
        console.log(`Snapshot: docs/biome/latest.json (${report.generatedAt})`);
        for (const group of report.rules.slice(0, 10))
            console.log(
                `  ${group.count.toString().padStart(5)}  ${group.rule}`,
            );
        if (report.rules.length > 10)
            console.log(
                `  ${report.rules.length - 10} more categories in the summary.`,
            );
        if (report.biomeSummary.skipped)
            console.log(
                `Biome skipped ${report.biomeSummary.skipped} files; see the summary before treating this as full coverage.`,
            );
        console.log("Next: pnpm lint:biome list --severity error --limit 20");
        return options.check && report.bySeverity.error > 0 ? 1 : 0;
    } finally {
        fs.rmSync(rawPath, { force: true });
        fs.rmdirSync(temporary);
    }
}

function main(args) {
    const options = parseArgs(args);
    if (options.command === "help") {
        console.log(help);
        return 0;
    }
    if (options.command === "scan") return scan(options);
    const report = readReport();
    const output =
        options.command === "summary"
            ? summarize(report)
            : selectFindings(report, options);
    console.log(JSON.stringify(output, null, 2));
    return 0;
}

if (require.main === module) {
    try {
        process.exitCode = main(process.argv.slice(2));
    } catch (error) {
        console.error(`Biome report failed: ${error.message}`);
        process.exitCode = 2;
    }
}
