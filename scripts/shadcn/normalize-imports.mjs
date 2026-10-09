import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Route generated component dependencies through existing application extensions. */
export function normalizeComponentImports(source, wrappers) {
    return source.replace(
        /((?:from\s*|import\s*)["'])@repo\/design-system\/components\/ui\/([\w-]+)(["'])/g,
        (match, prefix, component, quote) =>
            wrappers.has(component)
                ? `${prefix}@repo/design-system/components/${component}${quote}`
                : match,
    );
}

async function main() {
    const components = fileURLToPath(
        new URL("../../packages/design-system/components/", import.meta.url),
    );
    const wrappers = new Set(
        (await readdir(components))
            .filter((name) => name.endsWith(".tsx"))
            .map((name) => name.slice(0, -4)),
    );
    const ui = path.join(components, "ui");
    let changed = 0;
    for (const file of await readdir(ui)) {
        if (!file.endsWith(".tsx") || !wrappers.has(file.slice(0, -4)))
            continue;
        const filename = path.join(ui, file);
        const source = await readFile(filename, "utf8");
        const normalized = normalizeComponentImports(source, wrappers);
        if (normalized === source) continue;
        await writeFile(filename, normalized);
        changed++;
    }
    console.log(
        `Normalized extension imports in ${changed} shadcn components.`,
    );
}

if (
    process.argv[1] &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
    await main();
}
