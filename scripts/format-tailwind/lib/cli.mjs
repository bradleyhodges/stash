/**
 * @file Command-line parsing and help text. Pure functions only: nothing in
 * this module touches the file system, so it is cheap to test.
 */

import { parseArgs } from "node:util";

import { DEFAULT_CONCURRENCY, SCOPE_ALIASES, SCOPES } from "../config.mjs";
import { suggest, UsageError } from "./utils.mjs";

/**
 * @typedef {object} CliOptions
 * @property {string[]} selectors  Scopes and/or targets to format.
 * @property {string[]} filePaths  Explicit files to format instead of targets.
 * @property {boolean} check       Report changes without writing files.
 * @property {boolean} prettier    Run the Prettier phase.
 * @property {boolean} biome       Run the Biome phase.
 * @property {boolean} cache       Read and write the Prettier cache.
 * @property {number} concurrency  Files formatted in parallel.
 * @property {boolean} bail        Stop at the first failure.
 * @property {boolean} list        List targets and exit.
 * @property {boolean} verbose     Show every change and diagnostic.
 * @property {boolean} quiet       Only show problems and the summary.
 * @property {boolean} color       Allow ANSI colours.
 * @property {boolean} help        Show help and exit.
 */

/** Option schema for `util.parseArgs`. */
const OPTION_SCHEMA = /** @type {const} */ ({
    scope: { type: "string", short: "s", multiple: true },
    files: { type: "boolean" },
    check: { type: "boolean" },
    prettier: { type: "boolean" },
    biome: { type: "boolean" },
    cache: { type: "boolean" },
    concurrency: { type: "string", short: "j" },
    bail: { type: "boolean" },
    list: { type: "boolean" },
    verbose: { type: "boolean", short: "v" },
    quiet: { type: "boolean", short: "q" },
    color: { type: "boolean" },
    help: { type: "boolean", short: "h" },
});

/** Every spelling accepted for long options, used for typo suggestions. */
const KNOWN_FLAGS = [
    "--scope",
    "--files",
    "--check",
    "--no-prettier",
    "--no-biome",
    "--no-cache",
    "--concurrency",
    "--bail",
    "--list",
    "--verbose",
    "--quiet",
    "--no-color",
    "--help",
];

const MAX_CONCURRENCY = 64;

/**
 * Translate a `util.parseArgs` failure into a friendly {@link UsageError}.
 *
 * @param {unknown} error - The error thrown by `parseArgs`.
 * @returns {UsageError} A user-facing error with a suggestion when possible.
 */
const toUsageError = (error) => {
    const message = error instanceof Error ? error.message : String(error);
    const unknown = /Unknown option '([^']+)'/.exec(message)?.[1];

    if (unknown) {
        const [closest] = suggest(unknown, KNOWN_FLAGS, 1);

        return new UsageError(`Unknown option ${unknown}.`, {
            hint: closest
                ? `Did you mean ${closest}? Run with --help for all options.`
                : "Run with --help for all options.",
        });
    }

    // parseArgs messages are already descriptive ("Option '-j, --concurrency
    // <value>' argument missing"); keep only the first sentence.
    const sentence = (message.split(/\.\s/)[0] ?? message).replace(/\.$/, "");

    return new UsageError(`${sentence}.`, {
        hint: "Run with --help for usage.",
    });
};

/**
 * Parse a `--concurrency` value.
 *
 * @param {string | undefined} raw - Raw flag value.
 * @returns {number} A validated concurrency.
 */
const parseConcurrency = (raw) => {
    if (raw === undefined) return DEFAULT_CONCURRENCY;

    const value = Number(raw);

    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1)
        throw new UsageError(`--concurrency must be a positive integer.`, {
            hint: `Received "${raw}".`,
        });

    if (value > MAX_CONCURRENCY)
        throw new UsageError(
            `--concurrency must be ${MAX_CONCURRENCY} or lower.`,
            { hint: `Received ${value}.` },
        );

    return value;
};

/**
 * Normalise a selector typed by a developer: trim, unify separators, drop
 * leading `./` and trailing slashes. Scope names and aliases are matched
 * case-insensitively; target paths keep their case.
 *
 * @param {string} raw - Raw selector.
 * @returns {string} Normalised selector (may be empty).
 */
export const normaliseSelector = (raw) => {
    const value = raw
        .trim()
        .replaceAll("\\", "/")
        .replace(/^(\.\/)+/, "")
        .replace(/\/+$/, "");
    const lower = value.toLowerCase();

    if (lower === "all" || Object.hasOwn(SCOPES, lower)) return lower;
    if (Object.hasOwn(SCOPE_ALIASES, lower))
        return SCOPE_ALIASES[lower] ?? lower;

    return value;
};

/**
 * Run `util.parseArgs` with the script's schema, converting its errors.
 *
 * @param {string[]} args - Arguments to parse.
 * @returns {{ values: Record<string, string | boolean | string[] | undefined>, positionals: string[] }}
 *          Raw parsed values and positionals.
 * @throws {UsageError} When an option is unknown or malformed.
 */
const parseRaw = (args) => {
    try {
        return parseArgs({
            args,
            options: OPTION_SCHEMA,
            allowPositionals: true,
            allowNegative: true,
            strict: true,
        });
    } catch (error) {
        throw toUsageError(error);
    }
};

/**
 * Parse process arguments into validated options.
 *
 * @param {readonly string[]} argv - Arguments after the script path.
 * @returns {CliOptions} Parsed options.
 * @throws {UsageError} When the arguments are invalid.
 */
export const parseCliArguments = (argv) => {
    // `pnpm format -- --check` forwards the separator; drop one leading `--`
    // so the flags after it are still treated as flags.
    const args = argv[0] === "--" ? argv.slice(1) : [...argv];
    const { values: raw, positionals } = parseRaw(args);

    /** @type {{ scope?: string[], concurrency?: string } & Record<string, boolean | undefined>} */
    const values = /** @type {any} */ (raw);

    // Accept both `--scope apps,workers` and `--scope apps --scope workers`.
    const scopeSelectors = (values.scope ?? [])
        .flatMap((value) => value.split(","))
        .map(normaliseSelector)
        .filter(Boolean);

    for (const selector of scopeSelectors) {
        if (selector === "all" || Object.hasOwn(SCOPES, selector)) continue;

        const [closest] = suggest(selector, Object.keys(SCOPES), 1);

        throw new UsageError(`Unknown scope "${selector}".`, {
            hint: closest
                ? `Did you mean "${closest}"? Valid scopes: ${Object.keys(SCOPES).join(", ")}.`
                : `Valid scopes: ${Object.keys(SCOPES).join(", ")}.`,
        });
    }

    const fileMode = values.files ?? false;
    const selectors = fileMode
        ? []
        : [...positionals.flatMap((value) => value.split(","))]
              .map(normaliseSelector)
              .filter(Boolean)
              .concat(scopeSelectors);
    const filePaths = fileMode
        ? positionals.map((value) => value.trim()).filter(Boolean)
        : [];

    /** @type {CliOptions} */
    const options = {
        selectors: [...new Set(selectors)],
        filePaths: [...new Set(filePaths)],
        check: values.check ?? false,
        prettier: values.prettier ?? true,
        biome: values.biome ?? true,
        cache: values.cache ?? true,
        concurrency: parseConcurrency(values.concurrency),
        bail: values.bail ?? false,
        list: values.list ?? false,
        verbose: values.verbose ?? false,
        quiet: values.quiet ?? false,
        color: values.color ?? true,
        help: values.help ?? false,
    };

    if (options.help || options.list) return options;

    if (fileMode && scopeSelectors.length)
        throw new UsageError("--files cannot be combined with --scope.", {
            hint: "Pass each file as a positional argument.",
        });

    if (fileMode && !options.filePaths.length)
        throw new UsageError("--files needs at least one file path.");

    if (options.quiet && options.verbose)
        throw new UsageError("--quiet and --verbose cannot be combined.");

    if (!options.prettier && !options.biome)
        throw new UsageError("Nothing to do: both phases are disabled.", {
            hint: "Remove --no-prettier or --no-biome.",
        });

    return options;
};

/**
 * Build the `--help` text.
 *
 * @param {import("chalk").ChalkInstance} c - Chalk instance for styling.
 * @returns {string} Help text.
 */
export const renderHelp = (c) => {
    const scopeRows = Object.entries(SCOPES).map(([key, scope]) => {
        const detail = scope.targets
            ? scope.targets
                  .map((target) => `${scope.directory}/${target.name}`)
                  .join(", ")
            : `${scope.directory}/* (${scope.description})`;

        return `    ${c.cyan(key.padEnd(10))}${detail}`;
    });

    return [
        "",
        `  ${c.bold("pnpm format")} ${c.dim("[scope | target ...] [options]")}`,
        "",
        "  Sorts Tailwind classes and formats source with Prettier, then applies",
        "  Biome's safe and unsafe fixes. Every scope runs when none is given.",
        "",
        `  ${c.bold("Scopes")}`,
        ...scopeRows,
        `    ${c.dim("Pass scope/name (e.g. apps/web) or a unique name (web) for one target.")}`,
        "",
        `  ${c.bold("Options")}`,
        `    ${c.cyan("-s, --scope <list>")}      Comma-separated scopes; may be repeated.`,
        `    ${c.cyan("    --files <path...>")}   Format only the explicit files (for lint-staged).`,
        `    ${c.cyan("    --check")}             Report what would change; write nothing.`,
        `    ${c.cyan("    --no-prettier")}       Skip the Prettier (Tailwind) phase.`,
        `    ${c.cyan("    --no-biome")}          Skip the Biome phase.`,
        `    ${c.cyan("    --no-cache")}          Re-check every file, ignoring the cache.`,
        `    ${c.cyan("-j, --concurrency <n>")}   Files formatted in parallel (1–64, default ${DEFAULT_CONCURRENCY}).`,
        `    ${c.cyan("    --bail")}              Stop at the first failure.`,
        `    ${c.cyan("    --list")}              List the resolved targets and exit.`,
        `    ${c.cyan("-v, --verbose")}           List every changed file and diagnostic.`,
        `    ${c.cyan("-q, --quiet")}             Only print problems and the summary.`,
        `    ${c.cyan("    --no-color")}          Disable colours (NO_COLOR is honoured).`,
        `    ${c.cyan("-h, --help")}              Show this help.`,
        "",
        `  ${c.bold("Examples")}`,
        `    ${c.green("pnpm format")}                     Format everything.`,
        `    ${c.green("pnpm format apps workers")}        Only apps and workers.`,
        `    ${c.green("pnpm format apps/web")}            Only the web app.`,
        `    ${c.green("pnpm format --files <path...>")}   Only the listed files.`,
        `    ${c.green("pnpm format packages --check")}    Preview changes in packages.`,
        "",
        `  ${c.bold("Exit codes")}`,
        `    ${c.dim("0")} success   ${c.dim("1")} unformattable files, Biome errors, or pending changes (--check)`,
        `    ${c.dim("2")} usage or tool failure   ${c.dim("130")} interrupted`,
        "",
    ].join("\n");
};
