/**
 * @file Tests for the merge engine and hunk auto-resolution.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import {
    createMergeEngine,
    equivalenceKey,
    hasConflictMarkers,
    parseMergeOutput,
    renderSegments,
    resolveHunk,
    stripComments,
} from "./merge.mjs";

const LABELS = { ours: "local", base: "kumo@1.0.0", theirs: "kumo@2.0.0" };

describe("equivalenceKey", () => {
    it("ignores whitespace, re-wrapping and trailing commas", () => {
        assert.equal(
            equivalenceKey("foo(a, b);\n"),
            equivalenceKey("foo(\n    a,\n    b,\n);\n"),
        );
    });

    it("ignores Tailwind class order inside string literals", () => {
        assert.equal(
            equivalenceKey('cn("relative z-[1] pointer-events-none flex")'),
            equivalenceKey('cn("pointer-events-none relative z-[1] flex")'),
        );
    });

    it("does not reorder prose or template strings", () => {
        assert.notEqual(
            equivalenceKey('t("hello world")'),
            equivalenceKey('t("world hello")'),
        );
        // The template literal is source text under test, not a template.
        const template = (/** @type {string} */ a, /** @type {string} */ b) =>
            `\`${a} $\{x} ${b}\``;

        assert.notEqual(
            equivalenceKey(template("a-b", "c-d")),
            equivalenceKey(template("c-d", "a-b")),
        );
    });

    it("keeps genuine token changes distinct", () => {
        assert.notEqual(
            equivalenceKey('"text-kumo-disabled p-2"'),
            equivalenceKey('"text-kumo-inactive p-2"'),
        );
    });
});

describe("stripComments", () => {
    it("removes line, block and JSX comments but not URLs in strings", () => {
        const source =
            'const a = "https://x.dev"; // note\n/* block */ b();\n{/* jsx */}\n';

        assert.equal(stripComments(source).includes("https://x.dev"), true);
        assert.equal(/note|block|jsx/.test(stripComments(source)), false);
    });
});

describe("resolveHunk", () => {
    it("takes local when both sides made the same change", () => {
        assert.deepEqual(
            resolveHunk(
                {
                    ours: "a(1, 2);\n",
                    base: "a();\n",
                    theirs: "a(\n  1,\n  2,\n);\n",
                },
                null,
            ),
            {
                text: "a(1, 2);\n",
                how: "equivalent",
            },
        );
    });

    it("keeps local when upstream only reformatted", () => {
        const result = resolveHunk(
            { ours: "mine();\n", base: '"b a-x"\n', theirs: '"a-x b"\n' },
            null,
        );

        assert.equal(result?.how, "upstream-cosmetic");
        assert.equal(result?.text, "mine();\n");
    });

    it("keeps a local deletion when upstream only reworded comments", () => {
        const result = resolveHunk(
            {
                ours: "",
                base: "// old\nx();\n",
                theirs: "// new wording\nx();\n",
            },
            null,
        );

        assert.equal(result?.how, "upstream-cosmetic");
        assert.equal(result?.text, "");
    });

    it("takes upstream when local only reformatted", () => {
        const result = resolveHunk(
            { ours: "x( 1 );\n", base: "x(1);\n", theirs: "x(2);\n" },
            null,
        );

        assert.equal(result?.how, "local-cosmetic");
        assert.equal(result?.text, "x(2);\n");
    });

    it("applies the fallback strategy only to genuine conflicts", () => {
        const hunk = { ours: "x(1);\n", base: "x(0);\n", theirs: "x(2);\n" };

        assert.equal(resolveHunk(hunk, null), null);
        assert.equal(resolveHunk(hunk, "ours")?.text, "x(1);\n");
        assert.equal(resolveHunk(hunk, "theirs")?.text, "x(2);\n");
        assert.equal(resolveHunk(hunk, "union")?.text, "x(1);\nx(2);\n");
    });
});

describe("parseMergeOutput / renderSegments", () => {
    const marker = (char) => char.repeat(31);
    const output = [
        "keep\n",
        `${marker("<")} local\n`,
        "x(1);\n",
        `${marker("|")} base\n`,
        "x(0);\n",
        `${marker("=")}\n`,
        "x(2);\n",
        `${marker(">")} upstream\n`,
        "=======\n", // a short run inside content is not a marker
        "tail",
    ].join("");

    it("splits text and hunks without confusing short marker-like lines", () => {
        const segments = parseMergeOutput(output);

        assert.equal(segments.length, 3);
        assert.deepEqual(segments[1], {
            type: "conflict",
            hunk: { ours: "x(1);\n", base: "x(0);\n", theirs: "x(2);\n" },
        });
        assert.equal(
            segments[2]?.type === "text" && segments[2].text,
            "=======\ntail",
        );
    });

    it("re-emits unresolved hunks with standard diff3 markers", () => {
        const rendered = renderSegments(parseMergeOutput(output), LABELS, null);

        assert.equal(rendered.unresolved, 1);
        assert.match(
            rendered.text,
            /^<{7} local\nx\(1\);\n\|{7} kumo@1\.0\.0\nx\(0\);\n={7}\nx\(2\);\n>{7} kumo@2\.0\.0\n/m,
        );
        assert.equal(hasConflictMarkers(rendered.text), true);
    });

    it("rejects unbalanced markers", () => {
        assert.throws(
            () => parseMergeOutput(`${marker("<")} local\nx\n`),
            /unbalanced/,
        );
    });
});

describe("createMergeEngine (git merge-file)", () => {
    /** @type {string} */
    let workRoot;
    /** @type {Awaited<ReturnType<typeof createMergeEngine>>} */
    let engine;

    before(async () => {
        workRoot = await fs.mkdtemp(path.join(os.tmpdir(), "kumo-merge-test-"));
        engine = await createMergeEngine({ workRoot });
    });

    after(() => fs.rm(workRoot, { recursive: true, force: true }));

    it("merges non-overlapping changes cleanly", async () => {
        const base = "a\nb\nc\nd\ne\n";
        const result = await engine.merge({
            ours: "A\nb\nc\nd\ne\n",
            base,
            theirs: "a\nb\nc\nd\nE\n",
            labels: LABELS,
            strategy: null,
        });

        assert.equal(result.unresolved, 0);
        assert.equal(result.text, "A\nb\nc\nd\nE\n");
    });

    it("auto-resolves a class-order-only upstream change", async () => {
        const result = await engine.merge({
            ours: 'cls("z-1 relative flex");\n',
            base: 'cls("relative z-[1] flex");\n',
            theirs: 'cls("z-[1] relative flex");\n',
            labels: LABELS,
            strategy: null,
        });

        // ours vs theirs differ in a real token (z-1 vs z-[1]); base vs
        // theirs only in order → upstream change is cosmetic → keep local.
        assert.equal(result.unresolved, 0);
        assert.equal(result.text, 'cls("z-1 relative flex");\n');
        assert.equal(result.resolved["upstream-cosmetic"], 1);
    });

    it("leaves genuine conflicts with markers", async () => {
        const result = await engine.merge({
            ours: "x(1);\n",
            base: "x(0);\n",
            theirs: "x(2);\n",
            labels: LABELS,
            strategy: null,
        });

        assert.equal(result.unresolved, 1);
        assert.equal(hasConflictMarkers(result.text), true);
    });

    it("handles add/add with an empty base", async () => {
        const result = await engine.merge({
            ours: "same\n",
            base: "",
            theirs: "same\n",
            labels: LABELS,
            strategy: null,
        });

        assert.equal(result.unresolved, 0);
        assert.equal(result.text, "same\n");
    });
});
