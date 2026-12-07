// scripts/generate-fonts-css.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const INPUT_FILE = path.join(ROOT_DIR, "fonts/index.ts");
const OUTPUT_FILE = path.join(ROOT_DIR, "styles/fonts.css");

/**
 * Strips single-line and multi-line comments while preserving string literals
 * so commented-out font definitions are ignored.
 */
function stripComments(code) {
    return code.replace(
        /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
        (match, stringLiteral) => (stringLiteral ? stringLiteral : ""),
    );
}

/**
 * Extracts CSS font variables from `fonts/index.ts`.
 */
function extractFontVariables(filePath) {
    if (!fs.existsSync(filePath)) {
        throw new Error(`Input file not found: ${filePath}`);
    }

    const rawSource = fs.readFileSync(filePath, "utf8");
    const cleanSource = stripComments(rawSource);

    const variables = new Set();

    // 1. Detect `geist/font/*` imports
    if (
        /["']geist\/font\/mono["']/.test(cleanSource) &&
        /\bGeistMono\b/.test(cleanSource)
    ) {
        variables.add("--font-geist-mono");
    }
    if (
        /["']geist\/font\/sans["']/.test(cleanSource) &&
        /\bGeistSans\b/.test(cleanSource)
    ) {
        variables.add("--font-geist-sans");
    }

    // 2. Match `variable: "--font-..."` or `variable: '--font-...'`
    const variableRegex = /\bvariable\s*:\s*["'](--font-[a-zA-Z0-9-_]+)["']/g;
    for (const match of cleanSource.matchAll(variableRegex)) {
        variables.add(match[1]);
    }

    return Array.from(variables).sort();
}

/**
 * Generates Tailwind v4 `@theme inline` CSS content.
 */
function generateCssContent(variables) {
    const header = [
        "/* ==========================================================================",
        " * AUTO-GENERATED FILE - DO NOT EDIT DIRECTLY",
        " * Generated from: fonts/index.ts",
        " * ========================================================================== */",
        "",
    ].join("\n");

    if (variables.length === 0) {
        return `${header}/* No --font-* variables found in fonts/index.ts */\n`;
    }

    const themeRules = variables
        .map((variable) => `  ${variable}: var(${variable});`)
        .join("\n");

    return `${header}@theme inline {\n${themeRules}\n}\n`;
}

function run() {
    try {
        const variables = extractFontVariables(INPUT_FILE);
        const nextCss = generateCssContent(variables);

        // Ensure output directory exists
        fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });

        // Skip disk write if content hasn't changed (prevents unnecessary bundler rebuild loops)
        if (fs.existsSync(OUTPUT_FILE)) {
            const currentCss = fs.readFileSync(OUTPUT_FILE, "utf8");
            if (currentCss === nextCss) {
                console.log(
                    `✓ ${path.relative(ROOT_DIR, OUTPUT_FILE)} is already up to date.`,
                );
                return;
            }
        }

        fs.writeFileSync(OUTPUT_FILE, nextCss, "utf8");
        console.log(
            `✓ Generated ${path.relative(ROOT_DIR, OUTPUT_FILE)} with ${variables.length} font variables:`,
            variables.join(", "),
        );
    } catch (error) {
        console.error("✖ Failed to generate fonts.css:", error.message);
        process.exit(1);
    }
}

run();
