import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
);

const INPUT_FILE = path.join(ROOT_DIR, "fonts/index.ts");

const OUTPUT_FILE = path.join(ROOT_DIR, "styles/fonts.css");

/** Generates the font aliases and skips writes when the CSS is already current. */
const run = () => {
    try {
        const variables = extractFontVariables(INPUT_FILE);
        const nextCss = generateCssContent(variables);
        const outputPath = path.relative(ROOT_DIR, OUTPUT_FILE);

        // Leave the file untouched when its contents match to avoid rebuild loops
        if (
            fs.existsSync(OUTPUT_FILE) &&
            fs.readFileSync(OUTPUT_FILE, "utf8") === nextCss
        ) {
            console.log(`✓ ${outputPath} is already up to date.`);
            return;
        }

        fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
        fs.writeFileSync(OUTPUT_FILE, nextCss, "utf8");
        console.log(
            `✓ Generated ${outputPath} with ${variables.length} font variables:`,
            variables.join(", "),
        );
    } catch (error) {
        console.error(
            "✖ Failed to generate fonts.css:",
            error instanceof Error ? error.message : String(error),
        );
        process.exit(1);
    }
};

/**
 * Extracts CSS font variables from the source file, including the Geist imports.
 *
 * @param {string} filePath - The TypeScript file that declares the fonts.
 *
 * @returns {string[]} Sorted, unique CSS custom property names.
 */
const extractFontVariables = (filePath) => {
    if (!fs.existsSync(filePath))
        throw new Error(`Input file not found: ${filePath}`);

    const rawSource = fs.readFileSync(filePath, "utf8");
    const cleanSource = stripComments(rawSource);

    const variables = new Set();

    // Geist supplies its custom property names through the imported font objects
    if (
        /["']geist\/font\/mono["']/.test(cleanSource) &&
        /\bGeistMono\b/.test(cleanSource)
    )
        variables.add("--font-geist-mono");

    if (
        /["']geist\/font\/sans["']/.test(cleanSource) &&
        /\bGeistSans\b/.test(cleanSource)
    )
        variables.add("--font-geist-sans");

    // Collect the custom property names passed explicitly to the other font loaders
    const variableRegex = /\bvariable\s*:\s*["'](--font-[a-zA-Z0-9-_]+)["']/g;
    for (const match of cleanSource.matchAll(variableRegex))
        variables.add(match[1]);

    return Array.from(variables).sort();
};

/**
 * Removes comments while preserving string literals used by the font declarations.
 *
 * @param {string} code - The source text of the font module.
 *
 * @returns {string} Source text with comments removed.
 */
const stripComments = (code) =>
    code.replace(
        /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
        (_match, stringLiteral) => stringLiteral ?? "",
    );

/**
 * Generates the Tailwind theme aliases that resolve to the loaded font variables.
 *
 * @param {string[]} variables - Sorted CSS custom property names.
 *
 * @returns {string} The generated stylesheet.
 */
const generateCssContent = (variables) => {
    const header = [
        "/* ==========================================================================",
        " * AUTO-GENERATED FILE - DO NOT EDIT DIRECTLY",
        " * Generated from: fonts/index.ts",
        " * ========================================================================== */",
        "",
    ].join("\n");

    if (variables.length === 0)
        return `${header}/* No --font-* variables found in fonts/index.ts */\n`;

    const themeRules = variables
        .map((variable) => `    ${variable}: var(${variable});`)
        .join("\n");

    return `${header}@theme inline {\n${themeRules}\n}\n`;
};

run();
