import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";

const packageRoot = new URL("../", import.meta.url);
const manifest = JSON.parse(
    await readFile(new URL("package.json", packageRoot), "utf8"),
);

test("domain entry points load without a database or server runtime", async () => {
    for (const [subpath, target] of Object.entries(manifest.exports)) {
        if (!target.endsWith("/*.ts")) continue;

        const directory = new URL(target.slice(0, -4), packageRoot);
        const files = await readdir(directory, { recursive: true });
        for (const file of files.filter((name) => name.endsWith(".ts"))) {
            const moduleName = file.replaceAll("\\", "/").slice(0, -3);
            const specifier = `@repo/shared/${subpath.slice(2).replace("*", moduleName)}`;
            const source = await readFile(
                new URL(file.replaceAll("\\", "/"), directory),
                "utf8",
            );

            // Shared contracts must never pull persistence or privileged runtime modules into clients.
            assert.doesNotMatch(
                source,
                /(?:from\s+|import\s*)["'](?:@repo\/database|server-only|node:|postgres|pg|drizzle-orm)/,
            );
            await import(specifier);
        }
    }
});

test("compatibility exports retain schema and identifier error identity", async () => {
    // Database modules use CommonJS under tsx; compare both paths in that same loader.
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
