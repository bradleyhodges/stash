/**
 * @file Console output and the machine-readable JSON report.
 */

import { styleText } from "node:util";

import { formatDuration, plural } from "./utils.mjs";

/** @typedef {import("./plan.mjs").Plan} Plan */
/** @typedef {import("./plan.mjs").PlanEntry} PlanEntry */

/**
 * Apply a style when the stream supports colour (honours NO_COLOR,
 * FORCE_COLOR and non-TTY output).
 *
 * @param {Parameters<typeof styleText>[0]} format - Style.
 * @param {string} text - Text.
 * @param {NodeJS.WriteStream} stream - Destination.
 * @returns {string} Styled text.
 */
const paint = (format, text, stream) => {
    try {
        return styleText(format, text, { stream });
    } catch {
        return text;
    }
};

/**
 * @typedef {object} Reporter
 * @property {(message: string) => void} step     Progress line.
 * @property {(message: string) => void} info     Plain line.
 * @property {(message: string) => void} summary  Line shown even with --quiet.
 * @property {(message: string) => void} detail   Verbose-only line.
 * @property {(message: string) => void} warn     Warning (always shown).
 * @property {(message: string, hint?: string, details?: string) => void} error
 * @property {(label: string) => () => string} timer  Returns elapsed text.
 */

/**
 * Create a reporter honouring `--verbose` / `--quiet`.
 *
 * @param {{ verbose: boolean, quiet: boolean }} options
 * @returns {Reporter}
 */
export const createReporter = ({ verbose, quiet }) => {
    const out = process.stdout;
    const err = process.stderr;

    return {
        step: (message) => {
            if (!quiet) out.write(`  ${paint("green", "✔", out)} ${message}\n`);
        },
        info: (message) => {
            if (!quiet) out.write(`${message}\n`);
        },
        summary: (message) => out.write(`${message}\n`),
        detail: (message) => {
            if (verbose) out.write(`${paint("dim", message, out)}\n`);
        },
        warn: (message) =>
            err.write(`  ${paint("yellow", "▲", err)} ${message}\n`),
        error: (message, hint, details) => {
            err.write(`\n  ${paint("red", "✖", err)} ${message}\n`);
            if (details)
                err.write(
                    `${paint("dim", details.replace(/^/gm, "    "), err)}\n`,
                );
            if (hint) err.write(`    ${paint("cyan", hint, err)}\n`);
            err.write("\n");
        },
        timer: () => {
            const started = performance.now();

            return () => formatDuration(performance.now() - started);
        },
    };
};

/** Display order and wording for each status. */
const STATUS_LABELS = /** @type {const} */ ([
    ["updated", "Updated", "pristine files fast-forwarded"],
    ["merged", "Merged", "your changes kept, upstream changes applied"],
    ["added", "Added", "new upstream files (installed components or --add)"],
    ["adopted", "Adopted", "local files identical to upstream, now tracked"],
    ["deleted", "Deleted", "removed upstream; you had not changed them"],
    [
        "kept-removed",
        "Kept",
        "removed upstream; your customised copy stays (untracked)",
    ],
    ["deleted-locally", "Ignored", "deleted locally; will not be re-created"],
    ["already-applied", "Current", "already contain the upstream change"],
    ["cosmetic", "Cosmetic", "upstream changed formatting only"],
    ["unchanged", "Unchanged", "no upstream change"],
    ["ignored", "Ignored", "matched the manifest ignore list"],
]);

/**
 * Print the plan summary.
 *
 * @param {object} input
 * @param {Plan} input.plan
 * @param {Reporter} input.reporter
 * @param {boolean} input.verbose
 * @param {string} input.mode - Conflict mode.
 * @param {boolean} input.dryRun
 * @returns {void}
 */
export const printSummary = ({ plan, reporter, verbose, mode, dryRun }) => {
    const out = process.stdout;
    /** @type {Map<string, PlanEntry[]>} */
    const byStatus = new Map();

    for (const entry of plan.entries)
        byStatus.set(entry.status, [
            ...(byStatus.get(entry.status) ?? []),
            entry,
        ]);

    reporter.summary("");

    for (const [status, label, description] of STATUS_LABELS) {
        const entries = byStatus.get(status) ?? [];

        if (!entries.length) continue;

        reporter.summary(
            `  ${label.padEnd(10)} ${String(entries.length).padStart(4)}  ${paint("dim", description, out)}`,
        );

        const showFiles =
            verbose ||
            [
                "merged",
                "added",
                "deleted",
                "kept-removed",
                "deleted-locally",
            ].includes(status);

        if (showFiles && entries.length <= 40)
            for (const entry of entries) {
                const resolved = Object.entries(entry.resolved ?? {})
                    .map(([how, count]) => `${count} ${how}`)
                    .join(", ");

                reporter.summary(
                    paint(
                        "dim",
                        `               ${entry.path}${resolved ? `  (auto-resolved: ${resolved})` : ""}`,
                        out,
                    ),
                );
            }
    }

    const conflicts = byStatus.get("conflict") ?? [];

    if (conflicts.length) {
        const hunks = conflicts.reduce(
            (sum, entry) => sum + (entry.conflict?.unresolved ?? 0),
            0,
        );
        const action =
            {
                markers: dryRun
                    ? "markers would be written in place"
                    : "markers written in place",
                keep: "left untouched; retried next run",
                abort: "nothing was written",
            }[/** @type {"markers" | "keep" | "abort"} */ (mode)] ?? "";

        reporter.summary(
            `  ${paint("red", "Conflicts".padEnd(10), out)} ${String(conflicts.length).padStart(4)}  ${paint(
                "dim",
                `${plural(hunks, "hunk")} need you — ${action}`,
                out,
            )}`,
        );

        for (const entry of conflicts)
            reporter.summary(
                `               ${entry.path}  ${paint("yellow", plural(entry.conflict?.unresolved ?? 0, "hunk"), out)}${
                    entry.conflict?.kind === "add-add"
                        ? paint("dim", "  (local file already existed)", out)
                        : ""
                }`,
            );
    }

    if (plan.available.length) {
        const units = new Set(
            plan.available.map((file) => file.split("/").slice(0, 2).join("/")),
        );

        reporter.summary(
            `  ${"Available".padEnd(10)} ${String(plan.available.length).padStart(4)}  ${paint(
                "dim",
                `upstream files for ${plural(units.size, "component")} you have not installed (install with --add "<glob>")`,
                out,
            )}`,
        );
        if (verbose)
            for (const unit of [...units].sort())
                reporter.summary(paint("dim", `               ${unit}`, out));
    }

    if (plan.ignoredUpstream)
        reporter.detail(
            `  ${plan.ignoredUpstream} upstream files skipped by the manifest ignore list.`,
        );

    reporter.summary("");
};

/**
 * Build the JSON report.
 *
 * @param {object} input
 * @param {string | null} input.from - Previous version.
 * @param {string} input.to - Target version.
 * @param {Plan} input.plan
 * @param {boolean} input.applied - Whether changes were written.
 * @param {string} input.mode - Conflict mode.
 * @returns {object} Serialisable report.
 */
export const buildReport = ({ from, to, plan, applied, mode }) => ({
    from,
    to,
    applied,
    conflictMode: mode,
    files: plan.entries.map((entry) => ({
        path: entry.path,
        status: entry.status,
        detail: entry.detail,
        resolved: entry.resolved,
        conflict: entry.conflict
            ? {
                  kind: entry.conflict.kind,
                  hunks: entry.conflict.unresolved,
                  base: entry.conflict.baseVersion,
              }
            : undefined,
    })),
    available: plan.available,
    ignore: plan.ignore,
});
