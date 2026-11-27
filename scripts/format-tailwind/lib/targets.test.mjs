/**
 * @file Tests for scope/target resolution and selector matching.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import {
    resolveCatalog,
    resolveFileSelection,
    resolveSelection,
} from "./targets.mjs";
import { UsageError } from "./utils.mjs";

/** @type {string} */
let root;

/** @type {import("./targets.mjs").Catalog} */
let catalog;

/** Scope definitions mirroring config.mjs, pointed at the fixture. */
const SCOPES = {
    apps: {
        directory: "apps",
        description: "Apps",
        targets: [
            { name: "web", stylesheet: "apps/web/styles.css" },
            { name: "docs" },
            { name: "pro" },
        ],
    },
    packages: {
        directory: "packages",
        description: "Packages",
        targets: [
            {
                name: "design-system",
                stylesheet: "packages/design-system/missing.css",
            },
            { name: "email/templates" },
        ],
    },
    workers: {
        directory: "workers",
        description: "Workers",
        discover: { markers: ["package.json", "wrangler.jsonc"] },
    },
};

/**
 * Create a directory (and optionally a file inside it) in the fixture.
 *
 * @param {string} relative - Directory relative to the fixture root.
 * @param {string} [file] - Optional file name to create inside it.
 * @param {string} [contents] - File contents.
 */
const make = async (relative, file, contents = "{}") => {
    const directory = path.join(root, ...relative.split("/"));

    await fs.mkdir(directory, { recursive: true });

    if (file) await fs.writeFile(path.join(directory, file), contents);
};

before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "format-tailwind-targets-"));

    await make("apps/web", "styles.css", "@import 'tailwindcss';");
    await make("apps/docs");
    // apps/pro is deliberately absent (like a private sub-repository).
    await make("packages/design-system");
    await make("packages/email/templates");

    await make("workers", ".gitignore", "ignored-worker/\n");
    await make("workers/alpha", "package.json");
    await make("workers/beta", "wrangler.jsonc");
    await make("workers/no-marker");
    await make("workers/.hidden", "package.json");
    await make("workers/node_modules", "package.json");
    await make("workers/ignored-worker", "package.json");

    catalog = await resolveCatalog(root, SCOPES);
});

after(async () => {
    await fs.rm(root, { recursive: true, force: true });
});

describe("resolveCatalog", () => {
    it("lists explicit targets and flags absent ones", () => {
        const apps = catalog.targets.filter(
            (target) => target.scope === "apps",
        );

        assert.deepEqual(
            apps.map((target) => [target.id, target.present]),
            [
                ["apps/web", true],
                ["apps/docs", true],
                ["apps/pro", false],
            ],
        );
    });

    it("discovers workers by marker, skipping hidden, node_modules, and ignored folders", () => {
        const workers = catalog.targets.filter(
            (target) => target.scope === "workers",
        );

        assert.deepEqual(
            workers.map((target) => target.id),
            ["workers/alpha", "workers/beta"],
        );
        assert.ok(workers.every((target) => target.discovered));
    });

    it("reports a configured stylesheet that does not exist", () => {
        const designSystem = catalog.targets.find(
            (target) => target.id === "packages/design-system",
        );
        const web = catalog.targets.find((target) => target.id === "apps/web");

        assert.match(designSystem?.problem ?? "", /does not exist/);
        assert.equal(web?.problem, undefined);
        assert.equal(
            web?.stylesheet,
            path.join(root, "apps", "web", "styles.css"),
        );
    });

    it("tolerates a missing scope directory", async () => {
        const sparse = await resolveCatalog(root, {
            ghosts: {
                directory: "ghosts",
                description: "None",
                discover: { markers: ["package.json"] },
            },
        });

        assert.equal(sparse.scopes[0]?.exists, false);
        assert.deepEqual(sparse.targets, []);
    });
});

describe("resolveSelection", () => {
    it("selects every present target by default", () => {
        const selection = resolveSelection(catalog, []);

        assert.equal(selection.narrowed, false);
        assert.deepEqual(
            selection.targets.map((target) => target.id),
            [
                "apps/web",
                "apps/docs",
                "packages/design-system",
                "packages/email/templates",
                "workers/alpha",
                "workers/beta",
            ],
        );
        assert.ok(
            selection.notices.some((notice) => notice.includes("apps/pro")),
        );
    });

    it("narrows to scopes and keeps catalog order", () => {
        const selection = resolveSelection(catalog, ["workers", "apps"]);

        assert.equal(selection.narrowed, true);
        assert.deepEqual(selection.scopes, ["apps", "workers"]);
        assert.equal(selection.targets[0]?.id, "apps/web");
    });

    it("treats selecting every scope as not narrowed", () => {
        assert.equal(
            resolveSelection(catalog, ["apps", "packages", "workers"]).narrowed,
            false,
        );
    });

    it("resolves scope/name and unique bare names", () => {
        assert.deepEqual(
            resolveSelection(catalog, ["packages/email/templates"]).targets.map(
                (target) => target.id,
            ),
            ["packages/email/templates"],
        );
        assert.deepEqual(
            resolveSelection(catalog, ["alpha"]).targets.map(
                (target) => target.id,
            ),
            ["workers/alpha"],
        );
    });

    it("rejects absent and unknown targets with guidance", () => {
        assert.throws(
            () => resolveSelection(catalog, ["apps/pro"]),
            (error) =>
                error instanceof UsageError &&
                /not present/.test(error.message),
        );
        assert.throws(
            () => resolveSelection(catalog, ["apps/wbe"]),
            (error) =>
                error instanceof UsageError &&
                /apps\/web/.test(error.hint ?? ""),
        );
    });
});

describe("resolveFileSelection", () => {
    it("maps explicit files to targets while retaining unowned files for Biome", () => {
        const webFile = path.join(root, "apps", "web", "page.tsx");
        const templateFile = path.join(
            root,
            "packages",
            "email",
            "templates",
            "welcome.tsx",
        );
        const unownedFile = path.join(root, "packages", "auth", "index.ts");
        const result = resolveFileSelection(catalog, [
            webFile,
            templateFile,
            unownedFile,
        ]);

        assert.deepEqual(result.files, [webFile, templateFile, unownedFile]);
        assert.deepEqual(
            result.selection.targets.map((target) => target.id),
            ["apps/web", "packages/email/templates"],
        );
        assert.deepEqual(
            [...result.filesByTarget.values()],
            [[webFile], [templateFile]],
        );
    });

    it("rejects files outside the repository", () => {
        assert.throws(
            () =>
                resolveFileSelection(catalog, [
                    path.resolve(root, "..", "outside.ts"),
                ]),
            UsageError,
        );
    });
});
