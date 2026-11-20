/**
 * @file Three-way merge engine.
 *
 * Wraps `git merge-file` (zealous diff3, histogram diff when available),
 * parses the result into clean text and conflict hunks, and then resolves
 * hunks that only *look* conflicting:
 *
 * 1. both sides made an equivalent change → take local;
 * 2. upstream's change is cosmetic (whitespace, re-wrapping, Tailwind class
 *    order) → keep local;
 * 3. local's change is cosmetic → take upstream.
 *
 * Remaining hunks can be resolved by a strategy (`ours`, `theirs`, `union`)
 * or are re-emitted with standard 7-character markers, including the base
 * section, so editors such as VS Code offer their merge UI.
 */

import fs from "node:fs/promises";
import path from "node:path";

import { TIMEOUTS } from "./config.mjs";
import { runProcess, ToolError } from "./utils.mjs";

/**
 * Marker width used while parsing. Far longer than anything plausible in
 * source, so a line of `=======` inside a comment can never be mistaken
 * for a marker. Unresolved hunks are re-emitted with the standard width.
 */
const PARSE_MARKER_SIZE = 31;

/** Standard marker width written for humans and editors. */
const OUTPUT_MARKER_SIZE = 7;

/**
 * @typedef {object} Hunk
 * @property {string} ours    Local text (LF, each line newline-terminated).
 * @property {string} base    Common-ancestor text.
 * @property {string} theirs  Upstream text.
 */

/**
 * @typedef {{ type: "text", text: string } | { type: "conflict", hunk: Hunk }} Segment
 */

/**
 * How a hunk was settled.
 *
 * @typedef {"equivalent" | "upstream-cosmetic" | "local-cosmetic" | "ours" | "theirs" | "union"} Resolution
 */

/**
 * @typedef {object} MergeResult
 * @property {string} text            Merged text; contains markers when
 *                                    `unresolved > 0`.
 * @property {number} hunks           Conflicting hunks reported by git.
 * @property {number} unresolved      Hunks still needing a human.
 * @property {Record<Resolution, number>} resolved  Automatic resolutions.
 */

/**
 * @typedef {object} MergeEngine
 * @property {(input: MergeInput) => Promise<MergeResult>} merge
 * @property {{ zdiff3: boolean, histogram: boolean }} capabilities
 */

/**
 * @typedef {object} MergeInput
 * @property {string} ours     Local text.
 * @property {string} base     Common ancestor (empty for add/add).
 * @property {string} theirs   Upstream text.
 * @property {{ ours: string, base: string, theirs: string }} labels
 * @property {"ours" | "theirs" | "union" | null} strategy  Fallback for
 *           genuinely conflicting hunks; `null` leaves markers.
 */

/** Matches a quoted string literal (single, double or template). */
const STRING_LITERAL = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;

/** A token that looks like a utility class rather than prose. */
const CLASS_LIKE = /[-:[\]/]/;

/**
 * Reduce text to a key that ignores formatting-only differences: all
 * whitespace (including line wrapping) is collapsed, and the tokens of
 * class-list-like string literals are sorted.
 *
 * @param {string} text - Hunk text.
 * @returns {string} Comparison key.
 */
export const equivalenceKey = (text) =>
    text
        .replace(STRING_LITERAL, (match, quote, body) => {
            const tokens = String(body).trim().split(/\s+/).filter(Boolean);

            if (
                tokens.length < 2 ||
                String(body).includes("${") ||
                !tokens.some((token) => CLASS_LIKE.test(token))
            )
                return match;

            return `${quote}${tokens.sort().join(" ")}${quote}`;
        })
        // Prettier adds trailing commas and statement semicolons as it
        // re-wraps code; neither changes meaning.
        .replace(/,(\s*[)\]}])/g, "$1")
        .replace(/;[ \t]*$/gm, "")
        // Whitespace next to punctuation is pure layout.
        .replace(/\s*([()[\]{},;:<>=?|&+*/])\s*/g, "$1")
        .replace(/\s+/g, " ")
        .trim();

/**
 * Remove `//` and `/* *\/` comments (and JSX `{/* *\/}` wrappers) while
 * respecting string and template literals.
 *
 * @param {string} text - Source text.
 * @returns {string} Text without comments.
 */
export const stripComments = (text) => {
    let output = "";
    /** @type {string | null} */
    let quote = null;

    for (let index = 0; index < text.length; index++) {
        const char = /** @type {string} */ (text[index]);
        const next = text[index + 1];

        if (quote) {
            output += char;

            if (char === "\\") output += text[++index] ?? "";
            else if (char === quote) quote = null;
            continue;
        }

        if (char === '"' || char === "'" || char === "`") {
            quote = char;
            output += char;
        } else if (char === "/" && next === "/" && text[index - 1] !== ":") {
            while (index < text.length && text[index] !== "\n") index++;
            output += "\n";
        } else if (char === "/" && next === "*") {
            const end = text.indexOf("*/", index + 2);

            index = end === -1 ? text.length : end + 1;
            output += " ";
        } else {
            output += char;
        }
    }

    // `{/* comment */}` in JSX leaves an empty expression container.
    return output.replace(/\{\s*\}/g, "");
};

/**
 * Settle a hunk without a human where that is provably safe, or by the
 * requested fallback strategy.
 *
 * @param {Hunk} hunk - Conflict hunk.
 * @param {"ours" | "theirs" | "union" | null} strategy - Fallback.
 * @returns {{ text: string, how: Resolution } | null} Resolution, if any.
 */
export const resolveHunk = (hunk, strategy) => {
    const ours = equivalenceKey(hunk.ours);
    const base = equivalenceKey(hunk.base);
    const theirs = equivalenceKey(hunk.theirs);

    if (ours === theirs) return { text: hunk.ours, how: "equivalent" };
    if (base === theirs) return { text: hunk.ours, how: "upstream-cosmetic" };
    if (base === ours) return { text: hunk.theirs, how: "local-cosmetic" };

    // Upstream only reworded comments in code you changed: keep yours. (The
    // reverse is deliberately not applied — your comments are never dropped.)
    if (
        equivalenceKey(stripComments(hunk.base)) ===
        equivalenceKey(stripComments(hunk.theirs))
    )
        return { text: hunk.ours, how: "upstream-cosmetic" };

    switch (strategy) {
        case "ours":
            return { text: hunk.ours, how: "ours" };
        case "theirs":
            return { text: hunk.theirs, how: "theirs" };
        case "union":
            return { text: `${hunk.ours}${hunk.theirs}`, how: "union" };
        default:
            return null;
    }
};

/**
 * Split `git merge-file` output into clean text and conflict hunks.
 *
 * @param {string} output - Merged text produced with diff3/zdiff3 markers.
 * @param {number} [size] - Marker width used when merging.
 * @returns {Segment[]} Segments in order.
 * @throws {ToolError} When the markers are malformed.
 */
export const parseMergeOutput = (output, size = PARSE_MARKER_SIZE) => {
    const open = "<".repeat(size);
    const baseMarker = "|".repeat(size);
    const separator = "=".repeat(size);
    const close = ">".repeat(size);
    const lines = output.split(/(?<=\n)/);
    /** @type {Segment[]} */
    const segments = [];
    let text = "";
    /** @type {"text" | "ours" | "base" | "theirs"} */
    let state = "text";
    /** @type {Hunk} */
    let hunk = { ours: "", base: "", theirs: "" };

    const isMarker = (
        /** @type {string} */ line,
        /** @type {string} */ marker,
    ) =>
        line.startsWith(marker) &&
        (line.length === marker.length ||
            /^[ \r\n]/.test(line.charAt(marker.length)));

    for (const line of lines) {
        if (state === "text" && isMarker(line, open)) {
            if (text) segments.push({ type: "text", text });
            text = "";
            hunk = { ours: "", base: "", theirs: "" };
            state = "ours";
        } else if (state === "ours" && isMarker(line, baseMarker)) {
            state = "base";
        } else if (
            (state === "ours" || state === "base") &&
            isMarker(line, separator)
        ) {
            state = "theirs";
        } else if (state === "theirs" && isMarker(line, close)) {
            segments.push({ type: "conflict", hunk });
            state = "text";
        } else if (state === "text") {
            text += line;
        } else {
            hunk[state] += line;
        }
    }

    if (state !== "text")
        throw new ToolError(
            "git merge-file produced unbalanced conflict markers.",
        );
    if (text) segments.push({ type: "text", text });

    return segments;
};

/**
 * Ensure a section ends with a newline so the following marker starts on
 * its own line.
 *
 * @param {string} text - Section text.
 * @returns {string} Text ending in `\n` (or empty).
 */
const terminated = (text) =>
    text === "" || text.endsWith("\n") ? text : `${text}\n`;

/**
 * Render segments, applying automatic resolutions and emitting standard
 * markers for whatever remains.
 *
 * @param {Segment[]} segments - Parsed merge.
 * @param {MergeInput["labels"]} labels - Marker labels.
 * @param {MergeInput["strategy"]} strategy - Fallback strategy.
 * @returns {Omit<MergeResult, "hunks">} Rendered result.
 */
export const renderSegments = (segments, labels, strategy) => {
    /** @type {Record<Resolution, number>} */
    const resolved = {
        equivalent: 0,
        "upstream-cosmetic": 0,
        "local-cosmetic": 0,
        ours: 0,
        theirs: 0,
        union: 0,
    };
    let unresolved = 0;
    let text = "";

    for (const segment of segments) {
        if (segment.type === "text") {
            text += segment.text;
            continue;
        }

        const resolution = resolveHunk(segment.hunk, strategy);

        if (resolution) {
            resolved[resolution.how]++;
            text += resolution.text;
            continue;
        }

        unresolved++;
        text = terminated(text);
        text += `${"<".repeat(OUTPUT_MARKER_SIZE)} ${labels.ours}\n${terminated(segment.hunk.ours)}`;
        text += `${"|".repeat(OUTPUT_MARKER_SIZE)} ${labels.base}\n${terminated(segment.hunk.base)}`;
        text += `${"=".repeat(OUTPUT_MARKER_SIZE)}\n${terminated(segment.hunk.theirs)}`;
        text += `${">".repeat(OUTPUT_MARKER_SIZE)} ${labels.theirs}\n`;
    }

    return { text, unresolved, resolved };
};

/** Matches a standard conflict marker line left in a file. */
const LEFTOVER_MARKER = /^(?:<{7}|>{7})(?: |$)|^={7}$|^\|{7}(?: |$)/m;

/**
 * Whether text still contains conflict markers.
 *
 * @param {string} text - File contents.
 * @returns {boolean} `true` when markers are present.
 */
export const hasConflictMarkers = (text) => LEFTOVER_MARKER.test(text);

/**
 * Create a merge engine. Probes the installed git for zealous diff3 and the
 * histogram algorithm (which produces tighter hunks on refactored code).
 *
 * @param {object} input
 * @param {string} input.workRoot - Scratch directory for merge inputs.
 * @param {AbortSignal} [input.signal] - Abort signal.
 * @returns {Promise<MergeEngine>}
 */
export const createMergeEngine = async ({ workRoot, signal }) => {
    const help = await runProcess("git", ["merge-file", "-h"], {
        timeoutMs: TIMEOUTS.gitLocal,
        signal,
    }).catch((error) => {
        throw new ToolError("git is not installed or not on PATH.", {
            cause: error,
        });
    });
    const usage = `${help.stdout}\n${help.stderr}`;
    const capabilities = {
        // Newer git prints negatable options as `--[no-]name`.
        zdiff3: /--(?:\[no-\])?zdiff3\b/.test(usage),
        histogram: /--(?:\[no-\])?diff-algorithm\b/.test(usage),
    };
    const directory = path.join(workRoot, "merge");
    let counter = 0;

    await fs.mkdir(directory, { recursive: true });

    return {
        capabilities,
        merge: async ({ ours, base, theirs, labels, strategy }) => {
            const id = String(counter++);
            const files = ["ours", "base", "theirs"].map((name) =>
                path.join(directory, `${id}.${name}`),
            );

            await Promise.all(
                [ours, base, theirs].map((text, index) =>
                    fs.writeFile(
                        /** @type {string} */ (files[index]),
                        text,
                        "utf8",
                    ),
                ),
            );

            try {
                const result = await runProcess(
                    "git",
                    [
                        "merge-file",
                        "--stdout",
                        capabilities.zdiff3 ? "--zdiff3" : "--diff3",
                        ...(capabilities.histogram
                            ? ["--diff-algorithm=histogram"]
                            : []),
                        `--marker-size=${PARSE_MARKER_SIZE}`,
                        "-L",
                        labels.ours,
                        "-L",
                        labels.base,
                        "-L",
                        labels.theirs,
                        ...files,
                    ],
                    { timeoutMs: TIMEOUTS.gitLocal, signal },
                );

                // Exit status is the conflict count (clamped); >= 128 is an error.
                if (
                    result.code === null ||
                    result.code < 0 ||
                    result.code >= 128 ||
                    result.timedOut
                )
                    throw new ToolError(
                        `git merge-file failed (exit ${result.code}).`,
                        { details: result.stderr.trim() },
                    );

                const segments = parseMergeOutput(result.stdout);
                const hunks = segments.filter(
                    (segment) => segment.type === "conflict",
                ).length;

                return { hunks, ...renderSegments(segments, labels, strategy) };
            } finally {
                await Promise.all(
                    files.map((file) =>
                        fs.rm(file, { force: true }).catch(() => undefined),
                    ),
                );
            }
        },
    };
};
