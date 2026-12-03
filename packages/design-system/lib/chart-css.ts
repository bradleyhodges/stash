const chartColorFunctions = new Set([
    "calc",
    "clamp",
    "color",
    "color-mix",
    "device-cmyk",
    "hsl",
    "hsla",
    "hwb",
    "lab",
    "lch",
    "light-dark",
    "max",
    "min",
    "oklab",
    "oklch",
    "rgb",
    "rgba",
    "var",
]);

/** Validate a chart-scoped identifier or custom property suffix before emitting CSS. */
export const isChartCssName = (value: string): boolean =>
    /^[\p{L}\p{N}_-]+$/u.test(value);

/** Allow color tokens and color functions without accepting raw style markup. */
export const isChartCssColor = (value: string): boolean => {
    if (!/^[\p{L}\p{N}_#%,.()+/\s-]+$/u.test(value)) return false;

    return Array.from(value.matchAll(/([\w-]+)\s*\(/g)).every((match) =>
        chartColorFunctions.has(match[1].toLowerCase()),
    );
};
