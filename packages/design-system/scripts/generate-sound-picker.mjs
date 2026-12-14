import { mkdtemp, readFile, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "tsup";

const picker = new URL("../sounds/picker.html", import.meta.url);
const source = await readFile(picker, "utf8");
const script = /<script>[\s\S]*?<\/script>/;
if (!script.test(source)) throw new Error("Missing the sound picker script.");

// Bundle the shared player into the existing page so it works directly from disk
const outDir = await mkdtemp(join(tmpdir(), "stash-sound-picker-"));
const output = join(outDir, "picker.js");

try {
    await build({
        config: false,
        entry: {
            picker: fileURLToPath(
                new URL("../sounds/picker.ts", import.meta.url),
            ),
        },
        platform: "browser",
        format: "iife",
        target: "es2022",
        minify: true,
        outDir,
        outExtension: () => ({ js: ".js" }),
    });

    // Use a callback to preserve dollar signs in the minified JavaScript
    const bundle = await readFile(output, "utf8");
    const html = source.replace(script, () => `<script>${bundle}</script>`);

    await writeFile(picker, html);
} finally {
    await rm(output, { force: true });
    await rmdir(outDir);
}
