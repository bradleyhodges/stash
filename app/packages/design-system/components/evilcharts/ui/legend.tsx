"use client";

import {
    getColorsCount,
    getPayloadConfigFromPayload,
    useChart,
} from "@repo/design-system/components/evilcharts/ui/chart";
import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";
import type {
    DefaultLegendContentProps,
    LegendProps as RechartsLegendProps,
} from "recharts";
import { useRecharts } from "./recharts-loader";

type ChartLegendVariant =
    | "square"
    | "circle"
    | "circle-outline"
    | "rounded-square"
    | "rounded-square-outline"
    | "vertical-bar"
    | "horizontal-bar";

function ChartLegendContent({
    className,
    hideIcon = false,
    nameKey,
    payload,
    verticalAlign,
    align = "right",
    selected,
    onSelectChange,
    isClickable,
    variant = "rounded-square",
}: React.ComponentProps<"div"> & {
    hideIcon?: boolean;
    nameKey?: string;
    selected?: string | null;
    isClickable?: boolean;
    onSelectChange?: (selected: string | null) => void;
    variant?: ChartLegendVariant;
} & DefaultLegendContentProps) {
    const { config } = useChart();

    if (!payload?.length) {
        return null;
    }

    return (
        <div
            className={cn(
                "flex select-none items-center gap-4",
                align === "left" && "justify-start",
                align === "center" && "justify-center",
                align === "right" && "justify-end",
                verticalAlign === "top" ? "pb-4" : "pt-4",
                className,
            )}
        >
            {payload.flatMap((item) => {
                if (item.type === "none") {
                    return [];
                }

                // For pie charts, item.value contains the sector name (e.g., "chrome")
                // For radial charts, the name is in item.payload[nameKey]
                // For other charts, item.dataKey contains the series name (e.g., "desktop")
                const payloadName =
                    nameKey && item.payload
                        ? (item.payload as Record<string, unknown>)[nameKey]
                        : undefined;
                const key = `${payloadName ?? item.value ?? item.dataKey ?? "value"}`;
                const itemConfig = getPayloadConfigFromPayload(
                    config,
                    item,
                    key,
                );
                const isSelected = selected === null || selected === key;

                // Get colors count for this item to determine gradient vs solid
                const colorsCount = itemConfig ? getColorsCount(itemConfig) : 1;

                const content = (
                    <>
                        {itemConfig?.icon && !hideIcon ? (
                            <itemConfig.icon />
                        ) : (
                            <LegendIndicator
                                variant={variant}
                                dataKey={key}
                                colorsCount={colorsCount}
                            />
                        )}
                        {itemConfig?.label}
                    </>
                );

                const itemClassName = cn(
                    "flex items-center gap-1.5 transition-opacity [&>svg]:h-3 [&>svg]:w-3 [&>svg]:text-muted-foreground",
                    !isSelected && "opacity-30",
                );

                if (isClickable) {
                    return (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={isSelected}
                            className={cn(
                                itemClassName,
                                "cursor-pointer appearance-none border-0 bg-transparent p-0 text-inherit",
                            )}
                            onClick={() => {
                                onSelectChange?.(selected === key ? null : key);
                            }}
                        >
                            {content}
                        </button>
                    );
                }

                return (
                    <div key={key} className={itemClassName}>
                        {content}
                    </div>
                );
            })}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Legend indicator — each variant gets its own branch so future variants
// can diverge freely in markup & style.
// ---------------------------------------------------------------------------

function LegendIndicator({
    variant,
    dataKey,
    colorsCount,
}: {
    variant: ChartLegendVariant;
    dataKey: string;
    colorsCount: number;
}) {
    const fillStyle = getLegendFillStyle(dataKey, colorsCount);
    const outlineStyle = getLegendOutlineStyle(dataKey, colorsCount);

    switch (variant) {
        case "square":
            return <div className="h-2 w-2 shrink-0" style={fillStyle} />;

        case "circle":
            return (
                <div
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={fillStyle}
                />
            );

        case "circle-outline":
            return (
                <div
                    className="h-2.5 w-2.5 shrink-0 rounded-full p-[1.5px]"
                    style={outlineStyle}
                />
            );

        case "vertical-bar":
            return (
                <div
                    className="h-3 w-1 shrink-0 rounded-xs"
                    style={fillStyle}
                />
            );

        case "horizontal-bar":
            return (
                <div
                    className="h-1 w-3 shrink-0 rounded-xs"
                    style={fillStyle}
                />
            );

        case "rounded-square-outline":
            return (
                <div
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px] p-[1.5px]"
                    style={outlineStyle}
                />
            );

        case "rounded-square":
        default:
            return (
                <div
                    className="h-2 w-2 shrink-0 rounded-xs"
                    style={fillStyle}
                />
            );
    }
}

// ---------------------------------------------------------------------------
// Style helpers
// ---------------------------------------------------------------------------

/** Solid fill / gradient background for filled variants. */
function getLegendFillStyle(
    dataKey: string,
    colorsCount: number,
): React.CSSProperties {
    if (colorsCount <= 1) {
        return { backgroundColor: `var(--color-${dataKey}-0)` };
    }

    const stops = Array.from({ length: colorsCount }, (_, i) => {
        const offset = (i / (colorsCount - 1)) * 100;
        return `var(--color-${dataKey}-${i}) ${offset}%`;
    }).join(", ");

    return { background: `linear-gradient(to right, ${stops})` };
}

/**
 * Outline style for stroke variants.
 * Uses background + mask-composite to punch out the center, leaving only the
 * "border" visible. Works with both solid colors and gradients, and respects
 * border-radius — unlike plain `border-color`.
 */
function getLegendOutlineStyle(
    dataKey: string,
    colorsCount: number,
): React.CSSProperties {
    const maskStyle: React.CSSProperties = {
        WebkitMask:
            "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
        WebkitMaskComposite: "xor",
        mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
        maskComposite: "exclude",
    };

    if (colorsCount <= 1) {
        return {
            backgroundColor: `var(--color-${dataKey}-0)`,
            ...maskStyle,
        };
    }

    const stops = Array.from({ length: colorsCount }, (_, i) => {
        const offset = (i / (colorsCount - 1)) * 100;
        return `var(--color-${dataKey}-${i}) ${offset}%`;
    }).join(", ");

    return {
        background: `linear-gradient(to right, ${stops})`,
        ...maskStyle,
    };
}

function ChartLegend(props: RechartsLegendProps) {
    const { Legend: RechartsLegend } = useRecharts();

    return <RechartsLegend {...props} />;
}

export { ChartLegend, ChartLegendContent, type ChartLegendVariant };
