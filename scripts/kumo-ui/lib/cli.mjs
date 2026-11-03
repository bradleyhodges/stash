/**
 * @file Command-line parsing and help text for `pnpm bump-kumo-ui`.
 */

import os from "node:os";

import {
    CACHE_PATH,
    PACKAGE_NAME,
    TARGET_PATH,
    WORKSPACE_NAME,
} from "./config.mjs";
import { globToRegExp, parseSemver, UsageError } from "./utils.mjs";

/**
 * How unresolved conflict hunks are handled.
 *
 * - `markers`: write the merge with conflict markers in place (like git).
 * - `keep`:    leave conflicted files untouched and retry them next run.
 * - `abort`:   write nothing at all when any conflict remains.
 * - `ours`:    resolve every conflicting hunk in favour of local code.
 * - `theirs`:  resolve every conflicting hunk in favour of upstream.
 * - `union`:   keep both sides of every conflicting hunk.
 *
 * @typedef {"markers" | "keep" | "abort" | "ours" | "theirs" | "union"} ConflictMode
 */

/** @type {readonly ConflictMode[]} */
export const CONFLICT_MODES = Object.freeze([
    "markers",
    "keep",
    "abort",
    "ours",
    "theirs",
    "union",
]);

/**
 * @typedef {object} Options
 * @property {string | null} version     Requested version or dist-tag.
 * @property {string | null} base        Override the recorded base version.
 * @property {ConflictMode} conflicts    Conflict handling mode.
 * @property {string[]} preferUpstream   Globs resolved in upstream's favour.
 * @property {string[]} preferLocal      Globs resolved in local favour.
 * @property {string[]} add              Globs of upstream files to install.
 * @property {boolean} addNew            Install every new upstream file.
 * @property {boolean} normalise         Normalise upstream to house style.
 * @property {boolean} dryRun            Plan only; write nothing.
 * @property {boolean} force             Reconcile even when up to date.
 * @property {boolean} allowDirty        Skip the clean-working-tree check.
 * @property {boolean} allowDowngrade    Permit syncing an older version.
 * @property {boolean} offline           Never touch the network.
 * @property {boolean} cache             Use the persistent caches.
 * @property {boolean} keepTemp          Keep temporary clones.
 * @property {string | null} report      Write a JSON report to this path.
 * @property {number} concurrency        Parallel formatter/merge workers.
 * @property {boolean} verbose           List every file.
 * @property {boolean} quiet             Only print problems and the summary.
 * @property {boolean} help              Print help and exit.
 */

/** @returns {Options} Defaults. */
export const defaultOptions = () => ({
    version: null,
    base: null,
    conflicts: "markers",
    preferUpstream: [],
    preferLocal: [],
    add: [],
    addNew: false,
    normalise: true,
    dryRun: false,
    force: false,
    allowDirty: false,
    allowDowngrade: false,
    offline: false,
    cache: true,
    keepTemp: false,
    report: null,
    concurrency: Math.max(1, Math.min(8, os.availableParallelism?.() ?? 4)),
    verbose: false,
    quiet: false,
    help: false,
});

/** Boolean flags: name → [option key, value]. */
const FLAGS = Object.freeze({
    "--add-new": ["addNew", true],
    "--no-normalize": ["normalise", false],
    "--no-normalise": ["normalise", false],
    "--dry-run": ["dryRun", true],
    "--force": ["force", true],
    "--allow-dirty": ["allowDirty", true],
    "--allow-downgrade": ["allowDowngrade", true],
    "--offline": ["offline", true],
    "--no-cache": ["cache", false],
    "--keep-temp": ["keepTemp", true],
    "--verbose": ["verbose", true],
    "-v": ["verbose", true],
    "--quiet": ["quiet", true],
    "-q": ["quiet", true],
    "--help": ["help", true],
    "-h": ["help", true],
});

/** Flags that take a value. */
const VALUED = new Set([
    "--version",
    "--to",
    "--base",
    "--conflicts",
    "--prefer-upstream",
    "--prefer-local",
    "--add",
    "--report",
    "--concurrency",
    "-j",
]);

/** Dist-tags and versions are restricted to a conservative alphabet. */
const VERSION_OR_TAG = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/;

/**
 * Validate a glob supplied on the command line.
 *
 * @param {string} flag - Flag name (for messages).
 * @param {string} value - Raw value.
 * @returns {string} The normalised glob.
 */
const parseGlob = (flag, value) => {
    const glob = value.trim().replace(/\\/g, "/").replace(/^\.\//, "");

    if (!glob || glob.startsWith("/") || glob.split("/").includes(".."))
        throw new UsageError(
            `${flag} expects a glob relative to ${TARGET_PATH}.`,
            {
                hint: `Example: ${flag} "components/combobox/**"`,
            },
        );

    globToRegExp(glob);

    return glob;
};

/**
 * Parse command-line arguments.
 *
 * @param {readonly string[]} argv - Arguments after the script name.
 * @returns {Options} Parsed options.
 * @throws {UsageError} For unknown flags or invalid values.
 */
export const parseArguments = (argv) => {
    const options = defaultOptions();

    for (let index = 0; index < argv.length; index++) {
        const raw = /** @type {string} */ (argv[index]);

        // pnpm forwards a bare `--` separator verbatim.
        if (raw === "--") continue;

        const equals = raw.startsWith("--") ? raw.indexOf("=") : -1;
        const name = equals === -1 ? raw : raw.slice(0, equals);
        const inline = equals === -1 ? undefined : raw.slice(equals + 1);

        if (Object.hasOwn(FLAGS, name)) {
            if (inline !== undefined)
                throw new UsageError(`${name} does not take a value.`);

            const [key, value] =
                FLAGS[/** @type {keyof typeof FLAGS} */ (name)];

            /** @type {Record<string, unknown>} */ (options)[key] = value;
            continue;
        }

        // Legacy aliases kept so existing muscle memory keeps working.
        if (name === "--skip-conflicts" || name === "--ignore-conflicts") {
            options.conflicts = "keep";
            continue;
        }

        if (name === "--force-css") {
            options.preferUpstream.push("**/*.css");
            continue;
        }

        if (!VALUED.has(name))
            throw new UsageError(`Unknown argument: ${raw}`, {
                hint: "Run with --help to list the options.",
            });

        const value = inline ?? argv[++index];

        if (
            value === undefined ||
            (inline === undefined && value.startsWith("-"))
        )
            throw new UsageError(`${name} expects a value.`);

        switch (name) {
            case "--version":
            case "--to":
                if (!VERSION_OR_TAG.test(value))
                    throw new UsageError(
                        `"${value}" is not a valid version or dist-tag.`,
                    );
                options.version = value;
                break;
            case "--base":
                if (!parseSemver(value))
                    throw new UsageError(
                        `--base expects an exact version, got "${value}".`,
                    );
                options.base = value;
                break;
            case "--conflicts":
                if (
                    !CONFLICT_MODES.includes(
                        /** @type {ConflictMode} */ (value),
                    )
                )
                    throw new UsageError(
                        `--conflicts must be one of: ${CONFLICT_MODES.join(", ")}.`,
                    );
                options.conflicts = /** @type {ConflictMode} */ (value);
                break;
            case "--prefer-upstream":
                options.preferUpstream.push(parseGlob(name, value));
                break;
            case "--prefer-local":
                options.preferLocal.push(parseGlob(name, value));
                break;
            case "--add":
                options.add.push(parseGlob(name, value));
                break;
            case "--report":
                options.report = value;
                break;
            default: {
                const parsed = Number(value);

                if (!Number.isInteger(parsed) || parsed < 1 || parsed > 64)
                    throw new UsageError(
                        `${name} expects an integer between 1 and 64.`,
                    );
                options.concurrency = parsed;
            }
        }
    }

    if (options.verbose && options.quiet)
        throw new UsageError("--verbose and --quiet cannot be combined.");

    return options;
};

/** @returns {string} Help text. */
export const renderHelp = () => `Usage: pnpm bump-kumo-ui [options]

Synchronise ${PACKAGE_NAME} source into ${TARGET_PATH} while
keeping your local customisations. Upstream source is first normalised to
the repository's house style (Prettier + Biome), then three-way merged into
each file you have installed. Files and components you deleted stay deleted.

Version selection
  --version <v>            Version or dist-tag to sync (default: latest).
                           Alias: --to.
  --base <v>               Treat local files as derived from <v>. Use when
                           the recorded base is wrong, or to adopt an
                           existing copy that has no manifest.
  --allow-downgrade        Permit syncing an older version.

Conflicts
  --conflicts <mode>       markers (default): write git-style conflict
                             markers in place for you to resolve.
                           keep:   leave conflicted files untouched; they are
                             retried on the next run (nothing is lost).
                           abort:  write nothing if any conflict remains.
                           ours | theirs | union: resolve every remaining
                             conflicting hunk automatically.
  --prefer-upstream <glob> Resolve conflicting hunks in matching files in
                           upstream's favour (repeatable).
  --prefer-local <glob>    Resolve conflicting hunks in matching files in
                           your favour (repeatable).
  --force-css              Shorthand for --prefer-upstream "**/*.css".
  --skip-conflicts         Shorthand for --conflicts keep.

Scope
  --add <glob>             Install upstream files matching <glob>, e.g. a
                           component you do not have yet (repeatable).
  --add-new                Install every new upstream file.

Safety and performance
  --dry-run                Plan and report; write nothing.
  --force                  Reconcile even when already up to date.
  --allow-dirty            Skip the clean-working-tree check for the target.
  --offline                Use cached upstream snapshots only.
  --no-cache               Ignore ${CACHE_PATH}.
  --no-normalize           Merge raw upstream text (not recommended).
  -j, --concurrency <n>    Parallel formatter/merge workers (default: ${defaultOptions().concurrency}).
  --keep-temp              Keep temporary clones for debugging.
  --report <file>          Write a machine-readable JSON report.

Output
  -v, --verbose            List every file and decision.
  -q, --quiet              Only print problems and the summary.
  -h, --help               Show this message.

Exit codes: 0 success · 1 failure · 2 usage/unsafe state · 3 conflicts to
resolve · 130 interrupted. Review copies of conflicted files are written to
${TARGET_PATH}/${WORKSPACE_NAME}/<version>/.
`;
