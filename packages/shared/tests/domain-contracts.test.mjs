import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";

const PACKAGE_ROOT = new URL("../", import.meta.url);

const manifest = JSON.parse(
    await readFile(new URL("package.json", PACKAGE_ROOT), "utf8"),
);

test("domain entry points load without a database or server runtime", async () => {
    for (const [subpath, target] of Object.entries(manifest.exports)) {
        if (!target.endsWith("/*.ts")) continue;

        const directory = new URL(target.slice(0, -4), PACKAGE_ROOT);
        const files = await readdir(directory, { recursive: true });

        for (const file of files.filter((name) => name.endsWith(".ts"))) {
            const moduleName = file.replaceAll("\\", "/").slice(0, -3);
            const specifier = `@repo/shared/${subpath.slice(2).replace("*", moduleName)}`;
            const source = await readFile(
                new URL(file.replaceAll("\\", "/"), directory),
                "utf8",
            );

            // Shared contracts must not pull persistence or privileged runtime modules into clients
            assert.doesNotMatch(
                source,
                /(?:from\s+|import\s*)["'](?:@repo\/database|server-only|node:|postgres|pg|drizzle-orm)/,
            );
            await import(specifier);
        }
    }
});

test("compatibility exports retain schema and identifier error identity", async () => {
    // Use the same loader for both paths so the test compares their exported identities
    const require = createRequire(import.meta.url);
    const shared = require("@repo/shared/records/identifiers");
    const legacy = require("../../database/records/identifiers.ts");
    const schemas = require("@repo/shared/wealth/schemas");
    const legacySchemas = require("../../database/wealth/schemas.ts");

    assert.equal(shared.IdentifierError, legacy.IdentifierError);
    assert.equal(shared.ulidSchema, legacy.ulidSchema);
    for (const key of Object.keys(schemas))
        assert.equal(schemas[key], legacySchemas[key]);

    assert.throws(
        () => shared.fromPublicId("account", "txn_invalid"),
        legacy.IdentifierError,
    );
});

test("the package root resolves its existing public exports", async () => {
    const shared = await import("@repo/shared");
    assert.ok(Array.isArray(shared.RESTORE_PHASES));
});

test("release notes accept the editor schema link and keep strict field checks", async () => {
    const { releaseNotesFileSchema, RELEASE_CHANGE_TYPES } = await import(
        "../src/release-notes.ts"
    );
    const schema = JSON.parse(
        await readFile(
            new URL("../../release-notes/schema.json", PACKAGE_ROOT),
            "utf8",
        ),
    );

    // Keep editor suggestions in the same order as the rendered release sections
    assert.deepEqual(
        schema.definitions.change.properties.type.enum,
        RELEASE_CHANGE_TYPES,
    );

    const notes = {
        version: "1.2.1",
        published: true,
        date: "2026-12-09",
        changes: [{ type: "fix", text: "Keep the selected payee" }],
    };
    const linked = { $schema: "./schema.json", ...notes };

    assert.ok(releaseNotesFileSchema.safeParse(notes).success);
    assert.ok(releaseNotesFileSchema.safeParse(linked).success);
    assert.ok(
        !releaseNotesFileSchema.safeParse({ ...linked, typo: true }).success,
    );
});
