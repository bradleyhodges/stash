import type { TooltipComponentOption } from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { money } from "@/lib/wealth/format";

/**
 * Gives both plots the same tooltip surface and escapes bank labels before ECharts
 * inserts the markup. A grouped bar shares one data index across both series.
 */
export const insightTooltip = (
    trigger: "item" | "axis",
    content: (index: number) => ReactElement | null,
): TooltipComponentOption => ({
    trigger,
    appendTo: "body",
    confine: trigger === "axis",
    // Centre long labels over the ring without covering the total or clipping them on mobile
    position:
        trigger === "item"
            ? ([, y], _params, _element, _rect, { viewSize, contentSize }) => [
                  (viewSize[0] - contentSize[0]) / 2,
                  y < viewSize[1] / 2
                      ? Math.min(y - 12, viewSize[1] / 2 - 32) - contentSize[1]
                      : Math.max(y + 12, viewSize[1] / 2 + 32),
              ]
            : undefined,
    displayTransition: false,
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    extraCssText: "box-shadow: none; backdrop-filter: none;",
    formatter: (params) => {
        // Resolve the original report row so punctuation and non-Latin labels survive intact
        const item = Array.isArray(params) ? params[0] : params;
        const body = item && content(item.dataIndex);
        if (!body) return "";

        return renderToStaticMarkup(
            <div className="grid w-fit max-w-[min(85vw,18rem)] gap-2 rounded-md bg-foreground px-3 py-2 text-xs text-background">
                {body}
            </div>,
        );
    },
});

/** Pairs a legend marker with the exact amount in the report currency. */
export const TooltipAmount = ({
    label,
    colour,
    amount,
    currency,
}: {
    label: string;
    colour?: string;
    amount: number;
    currency: string;
}): ReactElement => (
    <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 items-center gap-1.5">
            {colour && (
                <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: colour }}
                />
            )}

            <span className="wrap-anywhere whitespace-normal">{label}</span>
        </span>

        <span className="font-semibold tabular-nums">
            {money(amount, currency)}
        </span>
    </div>
);
