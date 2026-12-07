/**
 * @file Terminal presentation: colours (chalk), spinners (ora), and the
 * progress bar (cli-progress), with graceful fallbacks for CI logs, pipes,
 * dumb terminals, `--quiet`, and terminals without Unicode support.
 *
 * Spinners and the progress bar are never active at the same time, which
 * keeps the cursor arithmetic of both libraries from colliding.
 */

import { Chalk } from "chalk";
import cliProgress from "cli-progress";
import ora from "ora";
import { formatCount, formatDuration, plural } from "./utils.mjs";

/**
 * @typedef {object} SpinnerHandle
 * @property {(text: string) => void} update  Replace the spinner text.
 * @property {(text: string) => void} succeed Persist a success line.
 * @property {(text: string) => void} warn    Persist a warning line.
 * @property {(text: string) => void} fail    Persist a failure line.
 * @property {() => void} stop                Remove the spinner silently.
 */

/**
 * @typedef {object} ProgressHandle
 * @property {(id: string) => void} setTarget Show which target is running.
 * @property {(update: { changed: boolean }) => void} tick Advance by one.
 * @property {(line: string) => void} log     Print a line above the bar.
 * @property {() => void} stop                Remove the bar.
 */

/**
 * @typedef {ReturnType<typeof createReporter>} Reporter
 */

/**
 * Best-effort Unicode detection, mirroring `is-unicode-supported`.
 *
 * @returns {boolean} `true` when box-drawing and check marks render.
 */
const supportsUnicode = () => {
    const { env } = process;

    if (process.platform !== "win32") return env.TERM !== "linux";

    return (
        Boolean(env.WT_SESSION) ||
        Boolean(env.TERMINUS_SUBLIME) ||
        env.ConEmuTask === "{cmd::Cmder}" ||
        env.TERM_PROGRAM === "vscode" ||
        env.TERM_PROGRAM === "Terminus-Sublime" ||
        env.TERMINAL_EMULATOR === "JetBrains-JediTerm" ||
        env.TERM === "xterm-256color" ||
        env.TERM === "alacritty"
    );
};

/**
 * Whether we are running under a CI system.
 *
 * @returns {boolean} `true` in CI.
 */
const isCI = () => {
    const { CI, CONTINUOUS_INTEGRATION, BUILD_NUMBER, GITHUB_ACTIONS } =
        process.env;

    return Boolean(
        (CI && CI !== "false") ||
            CONTINUOUS_INTEGRATION ||
            BUILD_NUMBER ||
            GITHUB_ACTIONS,
    );
};

/**
 * Chooses animated or static output using the capabilities of the calling terminal.
 *
 * @param {object} options
 * @param {boolean} options.color - Allow colours.
 * @param {boolean} options.quiet - Only print problems and the summary.
 * @param {boolean} options.verbose - Print every change and diagnostic.
 * @param {NodeJS.WriteStream} [options.stream] - Output stream.
 * @returns The reporter API.
 */
export const createReporter = ({
    color,
    quiet,
    verbose,
    stream = process.stdout,
}) => {
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: The standalone formatter reads the calling terminal type outside Turbo.
    const terminalType = process.env.TERM;

    // biome-ignore lint/suspicious/noUndeclaredEnvVars: The standalone formatter honours the user's terminal colour preference outside Turbo.
    const noColorSetting = process.env.NO_COLOR;

    // Treat zero-width terminals like pipes to avoid an endless spinner redraw loop
    const interactive =
        Boolean(stream.isTTY) &&
        (stream.columns ?? 0) > 0 &&
        !isCI() &&
        terminalType !== "dumb";

    // Any nonempty NO_COLOR value disables colour, including "0"
    const noColor = !color || Boolean(noColorSetting);
    const c = noColor ? new Chalk({ level: 0 }) : new Chalk();
    const unicode = supportsUnicode();

    const symbol = unicode
        ? {
              success: "✔",
              error: "✖",
              warning: "⚠",
              info: "ℹ",
              pending: "○",
              rule: "─",
              done: "✨",
              full: "█",
              empty: "░",
              bar: "│",
          }
        : {
              success: "√",
              error: "×",
              warning: "!",
              info: "i",
              pending: "o",
              rule: "-",
              done: "*",
              full: "#",
              empty: "-",
              bar: "|",
          };

    const marks = {
        success: c.green(symbol.success),
        error: c.red(symbol.error),
        warning: c.yellow(symbol.warning),
        info: c.blue(symbol.info),
        pending: c.dim(symbol.pending),
    };

    /** Track the spinner so interrupts can tidy the terminal. */
    /** @type {import("ora").Ora | undefined} */
    let activeSpinner;

    /** @type {cliProgress.MultiBar | undefined} */
    let activeBar;

    /**
     * Write one line.
     *
     * @param {string} [text] - Line contents.
     */
    const line = (text = "") => {
        stream.write(`${text}\n`);
    };

    /**
     * Create a spinner (or a static fallback).
     *
     * @param {string} text - Initial text.
     * @returns {SpinnerHandle} The spinner handle.
     */
    const spinner = (text) => {
        if (quiet)
            return {
                update: () => undefined,
                succeed: () => undefined,
                warn: (message) => line(`  ${marks.warning} ${message}`),
                fail: (message) => line(`  ${marks.error} ${message}`),
                stop: () => undefined,
            };

        if (!interactive)
            return {
                update: () => undefined,
                succeed: (message) => line(`  ${marks.success} ${message}`),
                warn: (message) => line(`  ${marks.warning} ${message}`),
                fail: (message) => line(`  ${marks.error} ${message}`),
                stop: () => undefined,
            };

        const instance = ora({
            text,
            stream,
            indent: 2,
            color: "cyan",
            isEnabled: true,
            spinner: unicode ? "dots" : "line",
        }).start();

        activeSpinner = instance;

        /**
         * Persist the spinner with a symbol.
         *
         * @param {string} mark - Coloured symbol.
         * @param {string} message - Final text.
         */
        const persist = (mark, message) => {
            instance.stopAndPersist({ symbol: mark, text: message });
            activeSpinner = undefined;
        };

        return {
            update: (message) => {
                instance.text = message;
            },
            succeed: (message) => persist(marks.success, message),
            warn: (message) => persist(marks.warning, message),
            fail: (message) => persist(marks.error, message),
            stop: () => {
                instance.stop();

                // ora parks the cursor at its indent column after clearing;
                // return to column 0 so the next line starts cleanly.
                stream.cursorTo?.(0);
                activeSpinner = undefined;
            },
        };
    };

    /**
     * Create a progress bar (or a line-by-line fallback).
     *
     * @param {object} input
     * @param {number} input.total - Total units of work.
     * @param {string} input.label - Bar label.
     * @returns {ProgressHandle} The progress handle.
     */
    const progress = ({ total, label }) => {
        if (quiet || !interactive || total === 0)
            return {
                setTarget: () => undefined,
                tick: () => undefined,
                log: (text) => {
                    if (!quiet) line(text);
                },
                stop: () => undefined,
            };

        let changed = 0;

        /**
         * Render the bar line.
         *
         * @param {unknown} _options - cli-progress options (unused).
         * @param {{ progress: number, value: number, total: number, eta: number, startTime: number }} params
         * @param {{ target?: string }} payload - Current target.
         * @returns {string} The rendered line.
         */
        const render = (_options, params, payload) => {
            const columns = stream.columns || 100;
            const width = Math.max(10, Math.min(30, columns - 72));
            const ratio = Math.min(1, Math.max(0, params.progress || 0));
            const filled = Math.round(ratio * width);
            const bar =
                c.cyan(symbol.full.repeat(filled)) +
                c.dim(symbol.empty.repeat(width - filled));
            const percentage = `${Math.floor(ratio * 100)}%`.padStart(4);
            const counts = `${formatCount(params.value)}/${formatCount(params.total)}`;
            const elapsed = formatDuration(Date.now() - params.startTime);
            const eta =
                params.value > 0 &&
                params.value < params.total &&
                Number.isFinite(params.eta)
                    ? ` · ETA ${formatDuration(params.eta * 1000)}`
                    : "";
            const separator = c.dim(` ${symbol.bar} `);
            const changes = changed
                ? c.dim(` · ${formatCount(changed)} changed`)
                : "";

            return `  ${c.bold(label)} ${bar} ${percentage}${separator}${counts}${separator}${payload.target ?? ""}${changes}${separator}${c.dim(`${elapsed}${eta}`)}`;
        };

        const multibar = new cliProgress.MultiBar(
            {
                stream,
                format: render,
                hideCursor: true,
                clearOnComplete: true,
                stopOnComplete: false,
                linewrap: false,
                gracefulExit: false,
                fps: 12,
                etaBuffer: 50,
            },
            cliProgress.Presets.shades_classic,
        );

        const element = multibar.create(total, 0, { target: "" });

        activeBar = multibar;

        return {
            setTarget: (id) => element.update({ target: c.bold(id) }),
            tick: ({ changed: didChange }) => {
                if (didChange) changed++;
                element.increment(1);
            },
            log: (text) => multibar.log(`${text}\n`),
            stop: () => {
                // Flush buffered log lines before the bar is cleared.
                multibar.update();
                multibar.stop();
                activeBar = undefined;
            },
        };
    };

    /**
     * Format the one-line result for a target.
     *
     * @param {import("./prettier.mjs").TargetResult} result - Target result.
     * @param {boolean} check - Whether `--check` is active.
     * @returns {string} The rendered line.
     */
    const targetLine = (result, check) => {
        const id = result.target.id.padEnd(26);
        const duration = result.durationMs
            ? c.dim(formatDuration(result.durationMs).padStart(7))
            : "";

        if (result.error)
            return `  ${marks.error} ${c.bold(id)} ${c.red(result.error)}`;
        if (!result.files)
            return `  ${marks.pending} ${c.bold(id)} ${c.dim("no matching files")}`;
        if (
            !result.completed &&
            !result.changed.length &&
            !result.unchanged &&
            !result.cached
        )
            return `  ${marks.pending} ${c.bold(id)} ${c.dim("not run")}`;

        /** @type {string[]} */
        const parts = [c.dim(plural(result.files, "file").padStart(11))];

        if (result.changed.length)
            parts.push(
                c.cyan(
                    `${formatCount(result.changed.length)} ${check ? "to format" : "formatted"}`,
                ),
            );
        if (result.failed.length)
            parts.push(c.red(`${formatCount(result.failed.length)} failed`));
        if (result.conflicts.length)
            parts.push(
                c.yellow(
                    `${formatCount(result.conflicts.length)} edited mid-run`,
                ),
            );
        if (result.skipped.length)
            parts.push(c.dim(`${formatCount(result.skipped.length)} skipped`));
        if (result.cached)
            parts.push(c.dim(`${formatCount(result.cached)} cached`));
        if (parts.length === 1) parts.push(c.green("no changes"));

        // In --check mode, pending changes deserve a warning, not a tick.
        const mark = result.failed.length
            ? marks.error
            : result.conflicts.length ||
                !result.completed ||
                (check && result.changed.length)
              ? marks.warning
              : marks.success;

        return `  ${mark} ${c.bold(id)} ${parts.join(c.dim(" · "))} ${duration}`;
    };

    return {
        c,
        marks,
        symbol,
        interactive,
        quiet,
        verbose,
        line,
        spinner,
        progress,
        targetLine,

        /** @param {string} text */
        dim: (text) => c.dim(text),

        /** Print a blank line unless quiet. */
        gap: () => {
            if (!quiet) line();
        },

        /** @param {string} text */
        info: (text) => {
            if (!quiet) line(`  ${marks.info} ${c.dim(text)}`);
        },

        /** @param {string} text */
        warn: (text) => line(`  ${marks.warning} ${c.yellow(text)}`),

        /** @param {string} text */
        error: (text) => line(`  ${marks.error} ${c.red(text)}`),

        /**
         * Print an indented detail line (always, or only when verbose).
         *
         * @param {string} text - Detail text.
         * @param {{ verboseOnly?: boolean }} [options]
         */
        detail: (text, { verboseOnly = false } = {}) => {
            if (verboseOnly && !verbose) return;

            line(`    ${text}`);
        },

        /** Draw a horizontal rule sized to the terminal. */
        rule: () => {
            const width = Math.min(
                72,
                Math.max(20, (stream.columns || 80) - 4),
            );

            line(`  ${c.dim(symbol.rule.repeat(width))}`);
        },

        /**
         * Restore the terminal after an interrupt or crash: stop any
         * spinner or bar and make sure the cursor is visible.
         */
        teardown: () => {
            try {
                activeSpinner?.stop();
                activeBar?.stop();

                if (interactive) stream.cursorTo?.(0);
            } catch {
                // Never let cosmetic clean-up mask the real problem.
            }

            activeSpinner = undefined;
            activeBar = undefined;

            if (interactive) stream.write("\u001B[?25h");
        },
    };
};
