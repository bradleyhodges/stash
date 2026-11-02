/**
 * @file Tests for the non-interactive reporter output used in CI and pipes.
 */

import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { describe, it } from "node:test";

import { createReporter } from "./reporter.mjs";

/**
 * Create a non-TTY stream that records everything written to it.
 *
 * @returns {{ stream: NodeJS.WriteStream, output: () => string }}
 */
const capture = () => {
    let buffer = "";
    const stream = new Writable({
        write(chunk, _encoding, callback) {
            buffer += chunk.toString();
            callback();
        },
    });

    return {
        stream: /** @type {NodeJS.WriteStream} */ (
            /** @type {unknown} */ (stream)
        ),
        output: () => buffer,
    };
};

/** A target result with sensible defaults. */
const result = (overrides = {}) => ({
    target: { id: "apps/web" },
    files: 10,
    changed: [],
    unchanged: 10,
    cached: 0,
    failed: [],
    conflicts: [],
    skipped: [],
    warnings: [],
    error: undefined,
    durationMs: 1200,
    completed: true,
    ...overrides,
});

describe("createReporter (non-interactive)", () => {
    it("prints static lines instead of spinners and never emits ANSI codes without colour", () => {
        const { stream, output } = capture();
        const reporter = createReporter({
            color: false,
            quiet: false,
            verbose: false,
            stream,
        });

        assert.equal(reporter.interactive, false);

        const spinner = reporter.spinner("Working…");

        spinner.update("Still working…");
        spinner.succeed("Done working");

        const progress = reporter.progress({ total: 3, label: "Formatting" });

        progress.tick({ changed: true });
        progress.log("a target line");
        progress.stop();

        // biome-ignore lint/suspicious/noControlCharactersInRegex: asserting the absence of ANSI escapes.
        assert.doesNotMatch(output(), /\u001B\[/);
        assert.match(output(), /Done working/);
        assert.match(output(), /a target line/);
        assert.doesNotMatch(output(), /Working…/);
    });

    it("suppresses informational output in quiet mode but keeps problems", () => {
        const { stream, output } = capture();
        const reporter = createReporter({
            color: false,
            quiet: true,
            verbose: false,
            stream,
        });

        reporter.info("informational");
        reporter.spinner("hidden").succeed("hidden success");
        reporter.spinner("shown").fail("visible failure");
        reporter
            .progress({ total: 1, label: "Formatting" })
            .log("hidden target line");

        assert.doesNotMatch(output(), /informational|hidden/);
        assert.match(output(), /visible failure/);
    });

    it("summarises target results", () => {
        const { stream } = capture();
        const reporter = createReporter({
            color: false,
            quiet: false,
            verbose: false,
            stream,
        });

        assert.match(reporter.targetLine(result(), false), /no changes/);
        assert.match(
            reporter.targetLine(
                result({ changed: ["a.ts", "b.ts"], unchanged: 8 }),
                false,
            ),
            /2 formatted/,
        );
        assert.match(
            reporter.targetLine(result({ changed: ["a.ts"] }), true),
            /1 to format/,
        );
        assert.match(
            reporter.targetLine(
                result({ failed: [{ file: "a.ts", message: "x" }] }),
                false,
            ),
            /1 failed/,
        );
        assert.match(
            reporter.targetLine(result({ files: 0, unchanged: 0 }), false),
            /no matching files/,
        );
        assert.match(
            reporter.targetLine(result({ error: "plugins failed" }), false),
            /plugins failed/,
        );
    });
});
