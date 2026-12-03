import type React from "react";

// Format: { THEME_NAME: CSS_SELECTOR }
export const THEMES = { light: "", dark: ".dark" } as const;

type ThemeKey = keyof typeof THEMES;

// All Keys are optional at first
type ThemeColorsBase = Partial<Record<ThemeKey, string[]>>;

// Require at least one theme key
type AtLeastOneThemeColor = {
    [K in ThemeKey]: Required<Pick<ThemeColorsBase, K>> &
        Partial<Omit<ThemeColorsBase, K>>;
}[ThemeKey];

const VALID_THEME_KEYS = Object.keys(THEMES) as ThemeKey[];

export type ChartConfig = Record<
    string,
    {
        label?: React.ReactNode;
        icon?: React.ComponentType;
        colors?: AtLeastOneThemeColor;
    }
>;

/** Require a usable palette for each provided theme. */
export const validateChartConfigColors = (config: ChartConfig): void => {
    for (const [key, value] of Object.entries(config)) {
        if (value.colors) {
            const palettes = VALID_THEME_KEYS.map(
                (themeKey) => value.colors?.[themeKey],
            ).filter((palette) => palette !== undefined);
            if (
                !palettes.length ||
                palettes.some(
                    (palette) =>
                        !Array.isArray(palette) ||
                        !palette.length ||
                        palette.some(
                            (color) =>
                                typeof color !== "string" || !color.trim(),
                        ),
                )
            ) {
                throw new Error(
                    `[EvilCharts] Invalid chart config for "${key}": provide a non-empty color palette for each configured theme (${VALID_THEME_KEYS.join(", ")}).`,
                );
            }
        }
    }
};

/** Preserve missing observations as gaps while accepting finite numeric values. */
export const lineObservation = (value: unknown): number | null => {
    if (
        typeof value !== "number" &&
        (typeof value !== "string" || !value.trim())
    )
        return null;

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

// Distribute colors evenly across slots, extra slots go to last color(s)
// Example: 2 colors for 4 slots -> [red, red, pink, pink]
// Example: 3 colors for 4 slots -> [red, pink, blue, blue]
export function distributeColors(
    colorsArray: string[],
    maxCount: number,
): string[] {
    const availableCount = colorsArray.length;
    if (availableCount >= maxCount) {
        return colorsArray.slice(0, maxCount);
    }

    const result: string[] = [];
    const baseSlots = Math.floor(maxCount / availableCount);
    const extraSlots = maxCount % availableCount;

    // First (availableCount - extraSlots) colors get baseSlots each.
    // Last extraSlots colors get (baseSlots + 1) each.
    for (let colorIdx = 0; colorIdx < availableCount; colorIdx++) {
        const isExtraColor = colorIdx >= availableCount - extraSlots;
        const slotsForThisColor = baseSlots + (isExtraColor ? 1 : 0);
        for (let j = 0; j < slotsForThisColor; j++) {
            result.push(colorsArray[colorIdx]);
        }
    }

    return result;
}

// Helper to extract item config from a payload.
export function getPayloadConfigFromPayload(
    config: ChartConfig,
    payload: unknown,
    key: string,
) {
    if (typeof payload !== "object" || payload === null) {
        return undefined;
    }

    const payloadPayload =
        "payload" in payload &&
        typeof payload.payload === "object" &&
        payload.payload !== null
            ? payload.payload
            : undefined;

    let configLabelKey: string = key;

    if (
        key in payload &&
        typeof payload[key as keyof typeof payload] === "string"
    ) {
        configLabelKey = payload[key as keyof typeof payload];
    } else if (
        payloadPayload &&
        key in payloadPayload &&
        typeof payloadPayload[key as keyof typeof payloadPayload] === "string"
    ) {
        configLabelKey = payloadPayload[key as keyof typeof payloadPayload];
    }

    return configLabelKey in config ? config[configLabelKey] : config[key];
}

// Format values to percent for expanded charts
export function axisValueToPercentFormatter(value: number) {
    return `${Math.round(value * 100).toFixed(0)}%`;
}

// Get max colors count across all themes for a config entry
export function getColorsCount(config: ChartConfig[string]): number {
    if (!config.colors) return 1;
    const counts = VALID_THEME_KEYS.map(
        (theme) => config.colors?.[theme]?.length ?? 0,
    );

    return Math.max(...counts, 1);
}

// Generate random loading data for skeleton/loading state
// min/max represent percentage of the range (0-100), defaults to 20-80 for realistic look
export const getLoadingData = (points = 10, min = 0, max = 70) => {
    const range = max - min;

    return Array.from({ length: points }, () => ({
        loading: Math.floor(Math.random() * range) + min,
    }));
};
