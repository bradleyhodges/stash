import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// A disposable, ignored fixture verifies the installed Next.js build pipeline without
// touching the application's routes, configuration or environment.
const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(
    new URL("../../../apps/web/package.json", import.meta.url),
);
const next = require.resolve("next/dist/bin/next");
const cache = join(root, ".cache");
await mkdir(cache, { recursive: true });
const fixture = await mkdtemp(join(cache, "next-integration-"));
await mkdir(join(fixture, "node_modules"));
for (const dependency of ["next", "react", "react-dom"]) {
    await symlink(
        dirname(require.resolve(`${dependency}/package.json`)),
        join(fixture, "node_modules", dependency),
        "junction",
    );
}
const app = join(fixture, "app");
await mkdir(join(app, "api"), { recursive: true });
const sdkPath = JSON.stringify(
    relative(app, join(root, "index.ts")).replaceAll("\\", "/"),
);
const routeSdkPath = JSON.stringify(
    relative(join(app, "api"), join(root, "index.ts")).replaceAll("\\", "/"),
);
await writeFile(
    join(fixture, "package.json"),
    JSON.stringify({ private: true, type: "module" }),
);
// Run Webpack in-process so the fixture captures the server-only diagnostic
await writeFile(
    join(fixture, "next.config.mjs"),
    `export default { outputFileTracingRoot: ${JSON.stringify(fileURLToPath(new URL("../../../", import.meta.url)))}, experimental: { cpus: 1, webpackBuildWorker: false }, poweredByHeader: false };\n`,
);
await writeFile(
    join(app, "layout.js"),
    "export default function Layout({children}) { return <html><body>{children}</body></html>; }\n",
);
await writeFile(
    join(app, "page.js"),
    `import { RedbarkClient } from ${sdkPath};
export default async function Page() {
  const sdk = new RedbarkClient({ apiKey: 'fixture-only', fetch: async () => Response.json({ object: 'account', id: 'server-sdk-verified' }) });
  const account = await sdk.getMe();
  return <main>{account.id}</main>;
}
`,
);
await writeFile(
    join(app, "api", "route.js"),
    `import { RedbarkClient } from ${routeSdkPath};
export const dynamic = 'force-static';
export async function GET() {
  const sdk = new RedbarkClient({ apiKey: 'fixture-only', fetch: async () => Response.json({ object: 'account', id: 'route-sdk-verified' }) });
  return Response.json(await sdk.getMe());
}
`,
);

/**
 * Build the disposable fixture with the installed Next.js compiler.
 *
 * @returns {Promise<{code: number | null, output: string}>} The exit status and compiler output.
 */
const build = () =>
    new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [next, "build", "--webpack"], {
            cwd: fixture,
            env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
            windowsHide: true,
        });
        let output = "";
        child.stdout.on("data", (data) => {
            output += data;
            process.stdout.write(data);
        });
        child.stderr.on("data", (data) => {
            output += data;
            process.stderr.write(data);
        });
        child.on("error", reject);
        // Wait for both pipes to drain before checking the compiler diagnostic
        child.on("close", (code) => resolve({ code, output }));
    });

const server = await build();
assert.equal(
    server.code,
    0,
    "Server Component and Route Handler build must succeed",
);
const html = await readFile(
    join(fixture, ".next/server/app/index.html"),
    "utf8",
);
assert.ok(
    html.includes("server-sdk-verified"),
    "Server Component must invoke SDK while prerendering",
);
const response = await readFile(
    join(fixture, ".next/server/app/api.body"),
    "utf8",
);
assert.equal(JSON.parse(response).id, "route-sdk-verified");
await writeFile(
    join(app, "page.js"),
    `'use client';\nimport { RedbarkClient } from ${sdkPath};\nexport default function Page() { return <main>{typeof RedbarkClient}</main>; }\n`,
);
const browser = await build();
assert.notEqual(browser.code, 0, "Client Component import must be rejected");
assert.match(browser.output, /server-only/);
console.log(
    `Next.js server invocation and client import rejection verified. Fixture: ${relative(dirname(root), fixture)}`,
);
