import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);

/** Hash the exact inline bytes sent to the browser; never allow arbitrary inline code. */
const integrity = (source) =>
    createHash("sha256").update(source).digest("base64");

/**
 * Compile editable TSX, CSS and browser TypeScript into one independent document.
 * React is used only during this build. The core server embeds the resulting JSON,
 * so startup does not need Next, React, a database, or an asset server at runtime.
 *
 * @param {string} outputDirectory - Destination for index.html and page.json.
 * @returns {Promise<{html: string, contentSecurityPolicy: string}>}
 */
export const buildStartup = async (
    outputDirectory = resolve(root, "out/startup"),
) => {
    const output = resolve(outputDirectory);
    await mkdir(output, { recursive: true });

    // A unique renderer avoids stale module caches and collisions with previews.
    const renderer = resolve(output, `.renderer-${randomUUID()}.cjs`);
    const common = {
        absWorkingDir: root,
        bundle: true,
        minify: true,
        logLevel: "silent",
    };

    try {
        const [, client, css, favicon] = await Promise.all([
            build({
                ...common,
                entryPoints: ["src/startup/render.tsx"],
                outfile: renderer,
                platform: "node",
                target: "node22",
                format: "cjs",
                jsx: "automatic",
                define: { "process.env.NODE_ENV": '"production"' },
            }),
            build({
                ...common,
                entryPoints: ["src/startup/startup-client.ts"],
                write: false,
                platform: "browser",
                target: "es2022",
                format: "iife",
            }),
            build({
                ...common,
                entryPoints: ["src/startup/styles.css"],
                write: false,
                target: "es2022",
            }),
            readFile(resolve(root, "src/startup/favicon.svg")),
        ]);
        const script = client.outputFiles[0].text;
        const styles = css.outputFiles[0].text;

        // Only repository-owned assets enter raw-text HTML elements.
        if (/<\/script/i.test(script) || /<\/style/i.test(styles))
            throw new Error("Startup assets contain an unsafe closing tag.");

        const { renderStartup } = require(renderer);
        const html = renderStartup({
            styles,
            script,
            favicon: favicon.toString("base64"),
        });
        const contentSecurityPolicy = [
            "default-src 'none'",
            `script-src 'sha256-${integrity(script)}'`,
            `style-src 'sha256-${integrity(styles)}'`,
            "img-src data:",
            "connect-src 'self'",
            "base-uri 'none'",
            "form-action 'none'",
            "frame-ancestors 'none'",
        ].join("; ");
        const page = { html, contentSecurityPolicy };

        // Replace complete files only; a failed build leaves the previous artifact usable.
        for (const [name, contents] of [
            ["index.html", html],
            ["page.json", `${JSON.stringify(page)}\n`],
        ]) {
            const destination = resolve(output, name);
            const temporary = `${destination}.${randomUUID()}.tmp`;
            try {
                await writeFile(temporary, contents);
                await rename(temporary, destination);
            } finally {
                await rm(temporary, { force: true });
            }
        }

        return page;
    } finally {
        delete require.cache[renderer];
        await rm(renderer, { force: true });
    }
};

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href
) {
    try {
        const { html } = await buildStartup(process.argv[2]);
        console.log(
            `Startup page built (${(Buffer.byteLength(html) / 1024).toFixed(1)} kB).`,
        );
        console.log("Edit src/startup; preview with pnpm preview:startup.");
    } catch (error) {
        console.error("Startup page build failed:", error);
        process.exitCode = 1;
    }
}
