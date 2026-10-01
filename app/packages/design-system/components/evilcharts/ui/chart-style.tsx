"use client";

import {
    type ChartConfig,
    distributeColors,
    getColorsCount,
    THEMES,
} from "./chart-utils";

const ChartStyle = ({ id, config }: { id: string; config: ChartConfig }) => {
    const colorConfig = Object.entries(config).filter(
        ([, config]) => config.colors,
    );

    if (!colorConfig.length) {
        return null;
    }

    const generateCssVars = (theme: keyof typeof THEMES) =>
        colorConfig
            .flatMap(([key, itemConfig]) => {
                const colorsArray = itemConfig.colors?.[theme];
                if (
                    !colorsArray ||
                    !Array.isArray(colorsArray) ||
                    colorsArray.length === 0
                ) {
                    return [];
                }

                const maxCount = getColorsCount(itemConfig);
                const distributedColors = distributeColors(
                    colorsArray,
                    maxCount,
                );

                return distributedColors.map(
                    (color, index) => `  --color-${key}-${index}: ${color};`,
                );
            })
            .join("\n");

    const css = Object.entries(THEMES)
        .map(
            ([theme, prefix]) =>
                `${prefix} [data-chart=${id}] {\n${generateCssVars(theme as keyof typeof THEMES)}\n}`,
        )
        .join("\n");

    return <style>{css}</style>;
};

export { ChartStyle };
