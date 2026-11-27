/**
 * @file Orchestrates a `pnpm format` run: parse arguments, resolve targets,
 * run Prettier then Biome, and report a clear summary with a meaningful exit
 * code. Every failure path restores the terminal before exiting.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CACHE_FILE, PRETTIER_CONFIG } from "../config.mjs";
import { resolveBiome, runBiomePhase } from "./biome.mjs";
import { createDisabledCache, loadCache } from "./cache.mjs";
import { parseCliArguments, renderHelp } from "./cli.mjs";
import { createPrettierEngine, runPrettierPhase } from "./prettier.mjs";
import { createReporter } from "./reporter.mjs";
import {
    resolveCatalog,
    resolveFileSelection,
    resolveSelection,
} from "./targets.mjs";
import {
    formatCount,
    formatDuration,
    InterruptError,
    plural,
    relativePosix,
    ToolError,
    UsageError,
} from "./utils.mjs";

/** Process exit codes. */
export const EXIT = Object.freeze({
    ok: 0,
    problems: 1,
    failure: 2,
    interrupted: 130,
});

/** How many items to list before collapsing the rest (without --verbose). */
const LIST_LIMIT = 15;

/** @typedef {import("./reporter.mjs").Reporter} Reporter */
/** @typedef {import("./cli.mjs").CliOptions} CliOptions */

/**
 * Find the workspace root by looking for `pnpm-workspace.yaml`, first above
 * this script and then above the current directory.
 *
 * @returns {string} Absolute repository root.
 * @throws {ToolError} When no workspace root can be found.
 */
export const findRepositoryRoot = () => {
    const starts = [
        path.dirname(fileURLToPath(import.meta.url)),
        process.cwd(),
    ];

    for (const start of starts) {
        for (
            let directory = path.resolve(start);
            ;
            directory = path.dirname(directory)
        ) {
            if (
                fs.existsSync(path.join(directory, "pnpm-workspace.yaml")) &&
                fs.existsSync(path.join(directory, "package.json"))
            )
                return directory;

            if (path.dirname(directory) === directory) break;
        }
    }

    throw new ToolError(
        "Could not find the repository root (no pnpm-workspace.yaml found).",
        {
            hint: "Run this script from inside the stash repository.",
        },
    );
};

/**
 * Show at most {@link LIST_LIMIT} items unless verbose, then a "+N more".
 *
 * @param {Reporter} reporter - Output.
 * @param {readonly string[]} items - Pre-formatted lines.
 */
const listItems = (reporter, items) => {
    const visible = reporter.verbose ? items : items.slice(0, LIST_LIMIT);

    for (const item of visible) reporter.detail(item);

    if (visible.length < items.length)
        reporter.detail(
            reporter.dim(
                `…and ${formatCount(items.length - visible.length)} more (use --verbose to see all).`,
            ),
        );
};

/**
 * Install SIGINT/SIGTERM handlers: the first signal asks the run to wind
 * down gracefully (in-flight files finish, the cache is saved); a second
 * forces an immediate exit.
 *
 * @param {AbortController} controller - Aborted on the first signal.
 * @param {Reporter} reporter - Used to tidy the terminal.
 * @returns {() => void} Removes the handlers.
 */
const installSignalHandlers = (controller, reporter) => {
    let interrupts = 0;

    /** @param {NodeJS.Signals} signal */
    const onSignal = (signal) => {
        interrupts++;

        if (interrupts > 1) {
            reporter.teardown();
            process.stderr.write("\nForce quit.\n");
            process.exit(EXIT.interrupted);
        }

        controller.abort(new InterruptError(signal));
    };

    const onExit = () => reporter.teardown();

    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);
    process.on("exit", onExit);

    return () => {
        process.off("SIGINT", onSignal);
        process.off("SIGTERM", onSignal);
        process.off("exit", onExit);
    };
};

/**
 * Print `--list` output.
 *
 * @param {Reporter} reporter - Output.
 * @param {import("./targets.mjs").Catalog} catalog - All targets.
 * @param {import("./targets.mjs").Selection} selection - Selected targets.
 */
const printList = (reporter, catalog, selection) => {
    const { c, marks } = reporter;
    const selected = new Set(selection.targets);

    reporter.line();

    for (const scope of catalog.scopes) {
        const suffix = scope.exists ? "" : c.dim(" (not present)");

        reporter.line(
            `  ${c.bold(scope.key)} ${c.dim(`${scope.relative}/`)}${suffix}`,
        );

        if (!scope.targets.length) reporter.detail(c.dim("no targets"));

        for (const target of scope.targets) {
            const mark = !target.present
                ? marks.pending
                : selected.has(target)
                  ? marks.success
                  : c.dim("·");
            const notes = [
                target.discovered ? "discovered" : "",
                target.stylesheet
                    ? `stylesheet ${path.relative(catalog.root, target.stylesheet).replaceAll("\\", "/")}`
                    : "",
                target.present ? "" : "not present",
                target.problem ?? "",
            ].filter(Boolean);

            reporter.line(
                `    ${mark} ${target.id.padEnd(28)}${c.dim(notes.join(" · "))}`,
            );
        }
    }

    reporter.line();
    reporter.line(
        `  ${c.dim(`${plural(selection.targets.length, "target")} selected. ${marks.success} selected  ${marks.pending} absent`)}`,
    );
    reporter.line();
};

/**
 * Print the run header.
 *
 * @param {Reporter} reporter - Output.
 * @param {object} context
 * @param {CliOptions} context.options
 * @param {import("./targets.mjs").Selection} context.selection
 * @param {string | undefined} context.prettierVersion
 * @param {string | undefined} context.biomeVersion
 */
const printHeader = (
    reporter,
    { options, selection, prettierVersion, biomeVersion },
) => {
    if (reporter.quiet) return;

    const { c } = reporter;
    const mode = options.check
        ? c.yellow("check mode · nothing will be written")
        : c.green("write mode");
    const tools = [
        prettierVersion && options.prettier
            ? `Prettier ${prettierVersion}`
            : "",
        biomeVersion && options.biome ? `Biome ${biomeVersion}` : "",
    ].filter(Boolean);

    // Summarise targets per scope: "apps 3 · packages 2 · workers 5".
    const perScope = selection.scopes.map(
        (scope) =>
            `${scope} ${selection.targets.filter((target) => target.scope === scope).length}`,
    );

    reporter.line();
    reporter.line(
        `  ${c.bold.cyan("format-tailwind")} ${c.dim("·")} ${mode} ${c.dim(`· ${tools.join(" · ")}`)}`,
    );
    reporter.line(
        `  ${c.dim(`${plural(selection.targets.length, "target")}${perScope.length ? ` (${perScope.join(" · ")})` : ""}`)}`,
    );

    for (const notice of selection.notices) reporter.info(notice);

    reporter.line();
};

/**
 * Report details that follow the Prettier phase: failures, conflicts,
 * pending changes (check mode), and warnings.
 *
 * @param {Reporter} reporter - Output.
 * @param {import("./prettier.mjs").PrettierPhaseResult} result - Phase result.
 * @param {CliOptions} options - CLI options.
 */
const printPrettierDetails = (reporter, result, options) => {
    const { c } = reporter;
    const failures = result.results.flatMap((entry) => entry.failed);
    const conflicts = result.results.flatMap((entry) => entry.conflicts);
    const skipped = result.results.flatMap((entry) => entry.skipped);
    const changed = result.results.flatMap((entry) => entry.changed);
    const warnings = [
        ...result.warnings,
        ...result.results.flatMap((entry) => entry.warnings),
    ];

    for (const error of result.errors) {
        reporter.gap();
        reporter.error(error);
    }

    if (failures.length) {
        reporter.gap();
        reporter.error(
            `Prettier could not format ${plural(failures.length, "file")}:`,
        );
        listItems(
            reporter,
            failures.map((failure) => {
                const location = failure.line
                    ? `:${failure.line}:${failure.column ?? 1}`
                    : "";
                const frame =
                    reporter.verbose && failure.frame
                        ? `\n${failure.frame
                              .split("\n")
                              .map((line) => `      ${c.dim(line)}`)
                              .join("\n")}`
                        : "";

                return `${c.bold(`${failure.file}${location}`)}  ${failure.message}${frame}`;
            }),
        );
    }

    if (conflicts.length) {
        reporter.gap();
        reporter.warn(
            `${plural(conflicts.length, "file")} changed while being formatted and ${conflicts.length === 1 ? "was" : "were"} left untouched. Run the command again:`,
        );
        listItems(reporter, conflicts);
    }

    if (options.check && changed.length) {
        reporter.gap();
        reporter.warn(
            `${plural(changed.length, "file")} would be reformatted by Prettier:`,
        );
        listItems(reporter, changed);
    } else if (reporter.verbose && changed.length) {
        reporter.gap();
        reporter.info(`Prettier formatted ${plural(changed.length, "file")}:`);
        listItems(reporter, changed);
    }

    if (skipped.length) {
        reporter.gap();
        reporter.info(
            `Skipped ${plural(skipped.length, "file")} (too large or not UTF-8)${reporter.verbose ? ":" : ". Use --verbose to list them."}`,
        );
        if (reporter.verbose) listItems(reporter, skipped);
    }

    // Advisory warnings are noise in --quiet mode; problems are not.
    if (reporter.quiet) return;

    for (const warning of new Set(warnings)) {
        reporter.gap();
        reporter.warn(warning);
    }
};

/**
 * Report the Biome phase.
 *
 * @param {Reporter} reporter - Output.
 * @param {import("./biome.mjs").BiomePhaseResult} result - Phase result.
 * @param {CliOptions} options - CLI options.
 */
const printBiomeResult = (reporter, result, options) => {
    const { c, marks } = reporter;
    const duration = c.dim(`(${formatDuration(result.durationMs)})`);

    if (result.aborted) return;

    if (result.error) {
        reporter.line(`  ${marks.error} ${c.red(result.error)} ${duration}`);

        // Show the tail of Biome's own output; that is where the cause is.
        const tail = (result.details ?? "")
            .split("\n")
            .filter(Boolean)
            .slice(reporter.verbose ? -200 : -12);

        for (const line of tail) reporter.detail(c.dim(line));
    }

    // A failure in one project still leaves the others' results to report.
    if (!result.summary) return;

    const summary = /** @type {import("./biome.mjs").BiomeSummary} */ (
        result.summary
    );
    const fixed = options.check
        ? ""
        : summary.changed
          ? `fixed ${plural(summary.changed, "file")}`
          : "nothing to fix";
    const remaining = [
        summary.errors ? c.red(plural(summary.errors, "error")) : "",
        summary.warnings ? c.yellow(plural(summary.warnings, "warning")) : "",
    ].filter(Boolean);
    const tail = remaining.length
        ? `${remaining.join(c.dim(" · "))} remaining`
        : c.green("no diagnostics");
    const mark = summary.errors
        ? marks.error
        : summary.warnings
          ? marks.warning
          : marks.success;
    const lead = options.check ? "Biome check" : "Biome";
    const projects =
        result.projects.length > 1
            ? c.dim(` across ${result.projects.length} Biome projects`)
            : "";

    if (!reporter.quiet || summary.errors)
        reporter.line(
            `  ${mark} ${lead} ${[fixed, tail].filter(Boolean).join(c.dim(" · "))}${projects} ${duration}`,
        );

    if (result.projects.length > 1)
        reporter.detail(
            c.dim(`Biome projects: ${result.projects.join(", ")}`),
            { verboseOnly: true },
        );

    if (summary.errorDiagnostics.length)
        listItems(
            reporter,
            summary.errorDiagnostics.map(
                (diagnostic) =>
                    `${c.bold(`${diagnostic.file ?? "(unknown file)"}${diagnostic.line ? `:${diagnostic.line}:${diagnostic.column ?? 1}` : ""}`)}  ${c.dim(diagnostic.rule)}  ${diagnostic.message}`,
            ),
        );

    if (summary.warnings && !reporter.quiet) {
        if (reporter.verbose) {
            listItems(
                reporter,
                summary.warningDiagnostics.map(
                    (diagnostic) =>
                        `${c.dim(`${diagnostic.file ?? "?"}${diagnostic.line ? `:${diagnostic.line}` : ""}`)}  ${c.yellow(diagnostic.rule)}  ${diagnostic.message}`,
                ),
            );
        } else {
            const top = summary.warningRules
                .slice(0, 3)
                .map(
                    (group) =>
                        `${group.rule.replace(/^lint\//, "")} ×${group.count}`,
                )
                .join(", ");
            const more =
                summary.warningRules.length > 3
                    ? `, +${summary.warningRules.length - 3} more rules`
                    : "";

            reporter.detail(c.dim(`Most frequent: ${top}${more}`));
        }
    }

    if (summary.parseSkipped.length && !reporter.quiet)
        reporter.detail(
            c.dim(
                `Skipped ${plural(summary.parseSkipped.length, "file")} with syntax errors.`,
            ),
        );

    if ((summary.errors || summary.warnings) && !reporter.quiet)
        reporter.detail(
            c.dim("Run `pnpm lint:biome` for a full, queryable report."),
        );
};

/**
 * Execute a run once arguments have been parsed.
 *
 * @param {CliOptions} options - Parsed options.
 * @param {Reporter} reporter - Output.
 * @param {AbortSignal} signal - Interrupt signal.
 * @returns {Promise<number>} Exit code.
 */
const run = async (options, reporter, signal) => {
    const started = performance.now();
    const root = findRepositoryRoot();

    // Run from the root so tool and plugin resolution never depend on where
    // the developer happened to invoke the script.
    process.chdir(root);

    const catalog = await resolveCatalog(root);
    const fileSelection = options.filePaths.length
        ? resolveFileSelection(catalog, options.filePaths)
        : undefined;
    const selection =
        fileSelection?.selection ??
        resolveSelection(catalog, options.selectors);

    if (options.list) {
        printList(reporter, catalog, selection);
        return EXIT.ok;
    }

    // Load both tools up front so a missing dependency fails fast, before
    // any file has been rewritten.
    const biome = options.biome ? await resolveBiome(root) : undefined;
    const engine =
        options.prettier && selection.targets.length
            ? await createPrettierEngine({
                  root,
                  configPath: path.resolve(root, PRETTIER_CONFIG),
              })
            : undefined;

    printHeader(reporter, {
        options,
        selection,
        prettierVersion: engine?.version,
        biomeVersion: biome?.version,
    });

    /** @type {import("./prettier.mjs").PrettierPhaseResult | undefined} */
    let prettier;

    if (engine) {
        const cache = options.cache
            ? await loadCache({
                  file: path.resolve(root, CACHE_FILE),
                  fingerprint: engine.fingerprint,
              })
            : createDisabledCache();

        if (cache.notice && reporter.verbose) reporter.info(cache.notice);

        prettier = await runPrettierPhase({
            root,
            engine,
            cache,
            targets: selection.targets,
            filesByTarget: fileSelection?.filesByTarget,
            check: options.check,
            concurrency: options.concurrency,
            bail: options.bail,
            signal,
            reporter,

            // Biome runs afterwards and owns layout; see formatFile().
            layoutOwnedElsewhere: Boolean(biome),
        });

        printPrettierDetails(reporter, prettier, options);
    } else if (options.prettier && !selection.targets.length) {
        reporter.info("No Prettier targets are present in this checkout.");
    }

    const prettierToolErrors =
        prettier?.results.filter((entry) => entry.error).length ?? 0;
    const prettierProblems =
        (prettier?.totals.failed ?? 0) + prettierToolErrors;

    // Biome runs repository-wide unless the developer narrowed the scope.
    /** @type {import("./biome.mjs").BiomePhaseResult | undefined} */
    let biomeResult;
    const skipBiome = signal.aborted || (options.bail && prettierProblems > 0);

    if (biome && !skipBiome) {
        const paths = fileSelection
            ? fileSelection.files.map((file) => relativePosix(root, file))
            : selection.narrowed
              ? selection.targets.map((target) => target.relative)
              : ["."];

        if (paths.length) {
            reporter.gap();
            biomeResult = await runBiomePhase({
                root,
                paths,
                check: options.check,
                signal,
                reporter,
                biome,
            });
            printBiomeResult(reporter, biomeResult, options);
        }
    } else if (biome && options.bail && prettierProblems && !signal.aborted) {
        reporter.gap();
        reporter.info("Skipped Biome because of --bail.");
    }

    // Work out the outcome.
    const elapsed = formatDuration(performance.now() - started);
    const { c, marks } = reporter;
    const biomeErrors = biomeResult?.summary?.errors ?? 0;
    const biomeFixed = options.check ? 0 : (biomeResult?.summary?.changed ?? 0);
    const prettierChanged = prettier?.totals.changed ?? 0;
    const toolFailure = prettierToolErrors > 0 || Boolean(biomeResult?.error);
    const pendingChanges = options.check && prettierChanged > 0;

    reporter.gap();
    reporter.rule();

    if (signal.aborted) {
        reporter.line(
            `  ${marks.error} ${c.bold("Interrupted")} after ${elapsed}. Files already written are kept and the cache was saved.`,
        );
        reporter.line();
        return EXIT.interrupted;
    }

    /** @type {string[]} */
    const problems = [];

    if (prettier?.totals.failed)
        problems.push(
            `${plural(prettier.totals.failed, "file")} Prettier could not parse`,
        );
    if (prettierToolErrors)
        problems.push(
            `${plural(prettierToolErrors, "target")} could not be formatted`,
        );
    if (biomeErrors) problems.push(`${plural(biomeErrors, "Biome error")}`);
    if (biomeResult?.error) problems.push("Biome failed to run");
    if (pendingChanges)
        problems.push(`${plural(prettierChanged, "file")} to format`);

    if (problems.length) {
        reporter.line(
            `  ${marks.error} ${c.bold("Finished with problems")} in ${elapsed}: ${problems.join(c.dim(" · "))}`,
        );

        if (pendingChanges)
            reporter.detail(c.dim("Run `pnpm format` to apply the changes."));
    } else if (options.check) {
        reporter.line(
            `  ${marks.success} ${c.bold("Everything is formatted")} ${c.dim(`(${elapsed})`)}`,
        );
    } else {
        const work = [
            prettier
                ? `Prettier formatted ${plural(prettierChanged, "file")}`
                : "",
            biomeResult?.summary
                ? `Biome fixed ${plural(biomeFixed, "file")}`
                : "",
        ].filter(Boolean);

        reporter.line(
            `  ${reporter.symbol.done} ${c.bold("Done")} in ${elapsed}${work.length ? c.dim(` · ${work.join(" · ")}`) : ""}`,
        );
    }

    reporter.line();

    if (toolFailure) return EXIT.failure;

    return problems.length ? EXIT.problems : EXIT.ok;
};

/**
 * Print a fatal error in a consistent style.
 *
 * @param {Reporter} reporter - Output.
 * @param {unknown} error - The error.
 */
const printFatal = (reporter, error) => {
    const { c } = reporter;

    reporter.line();

    if (error instanceof UsageError || error instanceof ToolError) {
        reporter.error(error.message);

        if (error.hint) reporter.detail(c.dim(error.hint));
        if (error instanceof ToolError && error.cause && reporter.verbose)
            reporter.detail(
                c.dim(
                    String(
                        /** @type {Error} */ (error.cause)?.stack ??
                            error.cause,
                    ),
                ),
            );
    } else {
        reporter.error(
            `Unexpected error: ${error instanceof Error ? error.message : String(error)}`,
        );

        if (error instanceof Error && error.stack)
            reporter.detail(c.dim(error.stack.split("\n").slice(1).join("\n")));

        reporter.detail(
            c.dim(
                "This is a bug in scripts/format-tailwind; please report it with the output above.",
            ),
        );
    }

    reporter.line();
};

/**
 * Entry point used by `index.mjs`.
 *
 * @param {readonly string[]} argv - Arguments after the script path.
 * @returns {Promise<number>} Exit code.
 */
export const main = async (argv) => {
    /** @type {CliOptions} */
    let options;

    try {
        options = parseCliArguments(argv);
    } catch (error) {
        const reporter = createReporter({
            color: !argv.includes("--no-color"),
            quiet: false,
            verbose: false,
        });

        printFatal(reporter, error);

        return EXIT.failure;
    }

    const reporter = createReporter(options);

    if (options.help) {
        reporter.line(renderHelp(reporter.c));
        return EXIT.ok;
    }

    const controller = new AbortController();
    const removeHandlers = installSignalHandlers(controller, reporter);

    try {
        return await run(options, reporter, controller.signal);
    } catch (error) {
        reporter.teardown();

        if (controller.signal.aborted) return EXIT.interrupted;

        printFatal(reporter, error);

        return EXIT.failure;
    } finally {
        reporter.teardown();
        removeHandlers();
    }
};
