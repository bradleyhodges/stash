import { cp, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
// Keep the migration source byte-for-byte: its checksum includes its companion script.
await mkdir(new URL("dist/database/scripts/", root), { recursive: true });
await Promise.all([
    cp(
        new URL("../../packages/database/drizzle/bootstrap", root),
        new URL("dist/database/drizzle/bootstrap", root),
        { recursive: true },
    ),
    ...["migrations.mjs", "instance-config-migration.mjs"].map((name) =>
        cp(
            new URL(`../../packages/database/scripts/${name}`, root),
            new URL(`dist/database/scripts/${name}`, root),
        ),
    ),
]);
// The unchanged migration dynamically imports this workspace package. Bundle its
// complete dependency graph beside the migration instead of shipping TS or links.
const cryptoPackage = new URL("dist/database/node_modules/@repo/crypto/", root);
await mkdir(cryptoPackage, { recursive: true });
await build({
    entryPoints: [
        fileURLToPath(new URL("../../packages/crypto/index.ts", root)),
    ],
    outfile: fileURLToPath(new URL("index.js", cryptoPackage)),
    platform: "node",
    target: "node22",
    format: "esm",
    bundle: true,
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
            exports: { ".": { "react-server": "./index.js" } },
        },
        null,
        2,
    )}\n`,
);
await build({
    absWorkingDir: fileURLToPath(root),
    entryPoints: ["src/index.ts"],
    outfile: "dist/index.js",
    platform: "node",
    target: "node22",
    format: "esm",
    bundle: true,
    packages: "external",
    sourcemap: true,
    legalComments: "linked",
    plugins: [
        {
            name: "database-runtime",
            setup(builder) {
                builder.onResolve(
                    { filter: /^@repo\/database\/connection-settings$/ },
                    () => ({
                        path: fileURLToPath(
                            new URL(
                                "../../packages/database/connection-settings.ts",
                                root,
                            ),
                        ),
                    }),
                );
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
