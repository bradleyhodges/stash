import type { CSSProperties, ReactElement } from "react";
import type { GrammarState, HighlighterCore } from "shiki/core";

const LANGUAGES = {
    bash: () => import("shiki/langs/shellscript.mjs"),
    css: () => import("shiki/langs/css.mjs"),
    diff: () => import("shiki/langs/diff.mjs"),
    html: () => import("shiki/langs/html.mjs"),
    javascript: () => import("shiki/langs/javascript.mjs"),
    json: () => import("shiki/langs/json.mjs"),
    jsx: () => import("shiki/langs/jsx.mjs"),
    markdown: () => import("shiki/langs/markdown.mjs"),
    python: () => import("shiki/langs/python.mjs"),
    sql: () => import("shiki/langs/sql.mjs"),
    tsx: () => import("shiki/langs/tsx.mjs"),
    typescript: () => import("shiki/langs/typescript.mjs"),
    yaml: () => import("shiki/langs/yaml.mjs"),
};

type HighlightLanguage = keyof typeof LANGUAGES;

const LANGUAGE_ALIASES = new Map<string, HighlightLanguage>([
    ["js", "javascript"],
    ["md", "markdown"],
    ["py", "python"],
    ["sh", "bash"],
    ["shell", "bash"],
    ["shellscript", "bash"],
    ["ts", "typescript"],
    ["yml", "yaml"],
    ["zsh", "bash"],
]);

let highlighter: Promise<HighlighterCore> | undefined;

interface LoadedHighlighter {
    highlight: (
        code: string,
        state?: GrammarState,
    ) => {
        lines: ReactElement[][];
        state: GrammarState | undefined;
    };
}

/**
 * Loads the requested grammar on its first use and provides a tokenizer for streamed code.
 *
 * @param language - A supported grammar name, alias or ANSI.
 *
 * @returns The highlighter, or null when the language is unsupported.
 */
export const loadHighlighter = async (
    language: string,
): Promise<LoadedHighlighter | null> => {
    const lang = getLanguage(language);
    if (!lang) return null;

    // Share the theme engine across snippets and lazy-load only requested grammars
    const shiki = await getHighlighter();
    if (lang !== "ansi" && !shiki.getLoadedLanguages().includes(lang))
        await shiki.loadLanguage(LANGUAGES[lang]);

    return {
        /**
         * Builds one React node list per source line and retains the final grammar state.
         *
         * @param code - The current source text or the next streamed portion.
         * @param state - The grammar state at the end of the preceding portion.
         */
        highlight: (code, state) => {
            const tokenize = (text: string): TokenLine[] =>
                shiki.codeToTokens(text, {
                    lang,
                    themes: { light: "github-light", dark: "github-dark" },
                    defaultColor: false,
                    grammarState: state,
                }).tokens;

            // Tokenize ANSI line by line so streamed chunks use the same colours as a full render
            const tokens =
                lang === "ansi"
                    ? code.split("\n").flatMap((line) => tokenize(line))
                    : tokenize(code);

            return {
                lines: tokens.map(renderTokenLine),
                state: shiki.getLastGrammarState(tokens),
            };
        },
    };
};

/**
 * Highlights a complete snippet for the light and dark themes.
 *
 * @param code - The source text to tokenize.
 * @param language - The language requested for the snippet.
 *
 * @returns The nodes for each line, or null when the language is unsupported.
 */
export const highlightCode = async (
    code: string,
    language: string,
): Promise<ReactElement[][] | null> => {
    const loaded = await loadHighlighter(language);

    return loaded ? loaded.highlight(code).lines : null;
};

const getLanguage = (language: string): HighlightLanguage | "ansi" | null => {
    const name = language.toLowerCase();

    if (name === "ansi") return name;
    if (Object.hasOwn(LANGUAGES, name)) return name as HighlightLanguage;

    return LANGUAGE_ALIASES.get(name) ?? null;
};

const getHighlighter = async (): Promise<HighlighterCore> => {
    if (!highlighter) {
        highlighter = (async () => {
            const [
                { createHighlighterCore },
                { createJavaScriptRegexEngine },
                githubLight,
                githubDark,
            ] = await Promise.all([
                import("shiki/core"),
                import("shiki/engine/javascript"),
                import("shiki/themes/github-light.mjs"),
                import("shiki/themes/github-dark.mjs"),
            ]);

            return createHighlighterCore({
                themes: [githubLight.default, githubDark.default],
                langs: [],
                engine: createJavaScriptRegexEngine({ forgiving: true }),
            });
        })();
    }

    return highlighter;
};

type TokenLine = ReturnType<HighlighterCore["codeToTokens"]>["tokens"][number];

/**
 * Renders one line with keys based on the visible text positions.
 *
 * @param tokens - The themed tokens for the line.
 *
 * @returns The syntax-coloured spans for that line.
 */
const renderTokenLine = (tokens: TokenLine): ReactElement[] => {
    // Shiki's ANSI tokens may report the same source offset for several spans
    let position = 0;

    return tokens.map((token) => {
        const key = position;
        position += token.content.length || 1;

        return (
            <span
                key={key}
                style={token.htmlStyle as CSSProperties}
                className="text-(--shiki-light) dark:text-(--shiki-dark)"
            >
                {token.content}
            </span>
        );
    });
};
