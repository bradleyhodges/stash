import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

import { buildStartup } from "./build-startup.mjs";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(
    await readFile(new URL("package.json", root), "utf8"),
);
const output = new URL("dist/", root);
let sourceCommit = process.env.STASH_SOURCE_COMMIT;
if (sourceCommit === undefined) {
    try {
        sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {
            cwd: fileURLToPath(root),
            encoding: "utf8",
            stdio: ["ignore", "pipe", "ignore"],
            windowsHide: true,
        }).trim();
    } catch {
        sourceCommit = undefined;
    }
}
if (sourceCommit !== undefined && !/^[a-f0-9]{7,64}$/.test(sourceCommit))
    throw new Error("Invalid STASH_SOURCE_COMMIT");
if (!fileURLToPath(output).startsWith(fileURLToPath(root)))
    throw new Error("Invalid build output directory");
await buildStartup();
await rm(output, { recursive: true, force: true });
// Keep the migration source byte-for-byte: its checksum includes its companion script.
await mkdir(new URL("dist/database/scripts/", root), { recursive: true });
await Promise.all([
    cp(
        new URL("../../packages/database/drizzle/bootstrap", root),
        new URL("dist/database/drizzle/bootstrap", root),
        { recursive: true },
    ),
    ...[
        "credential-cipher-migration.mjs",
        "migrations.mjs",
        "instance-config-migration.mjs",
        "pro-product-key-migration.mjs",
    ].map((name) =>
        cp(
            new URL(`../../packages/database/scripts/${name}`, root),
            new URL(`dist/database/scripts/${name}`, root),
        ),
    ),
]);
// Migration companions dynamically import this workspace package. Bundle its
// complete dependency graph beside the migration instead of shipping TS or links.
const cryptoPackage = new URL("dist/database/node_modules/@repo/crypto/", root);
await mkdir(cryptoPackage, { recursive: true });
await build({
    entryPoints: {
        index: fileURLToPath(new URL("../../packages/crypto/index.ts", root)),
        encryption: fileURLToPath(
            new URL("../../packages/crypto/encryption.ts", root),
        ),
    },
    outdir: fileURLToPath(cryptoPackage),
    platform: "node",
    target: "node22",
    format: "esm",
    bundle: true,
    splitting: true,
    conditions: ["react-server"],
    sourcemap: true,
    legalComments: "linked",
});
await writeFile(
    new URL("package.json", cryptoPackage),
    `${JSON.stringify(
        {
            name: "@repo/crypto",
            private: true,
            type: "module",
            exports: {
                ".": { "react-server": "./index.js" },
                "./encryption": { "react-server": "./encryption.js" },
            },
        },
        null,
        2,
    )}\n`,
);
await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: ["src/index.ts"],
    outdir: "dist",
    splitting: true,
    platform: "node",
    target: "node22",
    format: "esm",
    bundle: true,
    // Workspace packages publish TypeScript source. Compile that graph, while
    // declared server dependencies remain ordinary deployable Node packages.
    external: Object.keys(manifest.dependencies).filter(
        (name) => !name.startsWith("@repo/") && name !== "server-only",
    ),
    conditions: ["react-server"],
    banner: {
        js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);',
    },
    define: { __STASH_SOURCE_COMMIT__: JSON.stringify(sourceCommit ?? null) },
    sourcemap: true,
    legalComments: "linked",
    plugins: [
        {
            name: "database-runtime",
            setup(builder) {
                builder.onResolve(
                    { filter: /^@repo\/database\/scripts\/migrations\.mjs$/ },
                    () => ({
                        path: "./database/scripts/migrations.mjs",
                        external: true,
                    }),
                );
            },
        },
    ],
});
