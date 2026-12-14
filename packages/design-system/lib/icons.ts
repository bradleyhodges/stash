import {
    type IconLibraryName,
    iconLibraries,
    parseImportTemplate,
} from "shadcn/icons";

const PLACEHOLDER = /<IconPlaceholder\b([\s\S]*?)\/>/g;
const SELECTOR = /\s+(\w+)\s*=\s*(['"])([A-Za-z_]\w*)\2/g;
const NAMED_IMPORT =
    /^[ \t]*import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["'];?/gm;
const IMPORT_LINE =
    /^[ \t]*import\s+(?:(?:[\w$*, \t]+)?(?:\{[^}]*\})?\s*from\s*)?["'][^"']+["'][^\r\n]*/gm;

/**
 * Converts self-closing registry placeholders with quoted icon names into JSX.
 * Other props, including JSX expressions and spreads, retain their source text.
 * Import cleanup is limited to plain named imports in the generated preview.
 *
 * @param code - Registry source with one import declaration per line.
 * @param libraryName - Icon library selected for the preview.
 *
 * @returns The converted source, leaving unsupported placeholders intact.
 */
export const transformIcons = (
    code: string,
    libraryName: IconLibraryName,
): string => {
    const library = iconLibraries[libraryName];
    if (!library) return code;

    const usedIcons = new Set<string>();
    const replacedIcons = new Set<string>();

    // Remove only the library selectors of placeholders we can actually convert
    let preview = code.replace(PLACEHOLDER, (match, attrs: string) => {
        const selectors = new Map<string, string>();
        const props = attrs.replace(
            SELECTOR,
            (attr, key: string, _, name: string) => {
                if (!Object.hasOwn(iconLibraries, key)) return attr;

                selectors.set(key, name);
                return "";
            },
        );

        const name = selectors.get(libraryName);
        if (!name) return match;

        usedIcons.add(name);

        const tabler = selectors.get("tabler");
        if (tabler && libraryName !== "tabler") replacedIcons.add(tabler);

        // A caller-supplied stroke overrides the default on some library templates
        const usage = library.usage.replaceAll("ICON", name);
        const element = /\bstrokeWidth\s*=/.test(props)
            ? usage.replace(" strokeWidth={2}", "")
            : usage;

        return element.replace(/\s*\/>$/, () =>
            props.trim() ? ` ${props.trim()} />` : " />",
        );
    });

    if (!usedIcons.size) return code;

    // Count references outside imports so other JSX and unconverted placeholders keep their bindings
    const references = new Set(preview.replace(IMPORT_LINE, "").match(/\w+/g));
    if (!references.has("IconPlaceholder"))
        preview = removeNamedImport(preview, "IconPlaceholder");

    for (const icon of replacedIcons)
        if (!references.has(icon))
            preview = removeNamedImport(
                preview,
                icon,
                iconLibraries.tabler.export,
            );

    // Honour the library's template, including any supporting component imports
    const imports: string[] = [];
    for (const { moduleSpecifier, namedImports } of parseImportTemplate(
        library.import,
    )) {
        const existing = new Set<string>();

        for (const [, names, source] of preview.matchAll(NAMED_IMPORT)) {
            if (source !== moduleSpecifier) continue;

            for (const name of names.split(",")) existing.add(name.trim());
        }

        const missing = namedImports
            .flatMap((name) =>
                name === "ICON" ? [...usedIcons].sort() : [name],
            )
            .filter((name) => !existing.has(name));

        if (missing.length)
            imports.push(
                `import { ${missing.join(", ")} } from '${moduleSpecifier}'`,
            );
    }

    // Include trailing comments in the preceding line before inserting any new declarations
    if (imports.length) {
        const last =
            [...preview.matchAll(IMPORT_LINE)].at(-1) ??
            /^["']use client["'][^\r\n]*/m.exec(preview);
        const offset = last ? last.index + last[0].length : 0;

        preview = [
            preview.slice(0, offset),
            ...imports,
            preview.slice(offset).trimStart(),
        ]
            .filter(Boolean)
            .join("\n");
    }

    return `${preview.trim()}\n`;
};

/**
 * Removes an unaliased named binding once the caller has ruled out remaining uses.
 * Other specifiers, including aliases, stay attached to their original module.
 *
 * @param code - Preview source containing plain named imports.
 * @param identifier - Local name known to be unused.
 * @param moduleName - Optional restriction to the originating icon library.
 *
 * @returns Source without the binding or its now-empty declaration.
 */
const removeNamedImport = (
    code: string,
    identifier: string,
    moduleName?: string,
): string =>
    code.replace(NAMED_IMPORT, (match, names: string, source: string) => {
        if (moduleName && source !== moduleName) return match;

        const bindings = names
            .split(",")
            .map((name) => name.trim())
            .filter(Boolean);
        if (!bindings.includes(identifier)) return match;

        const remaining = bindings.filter((name) => name !== identifier);

        return remaining.length
            ? match.replace(names, ` ${remaining.join(", ")} `)
            : "";
    });
