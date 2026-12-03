import { expect, it } from "vitest";

import {
    tooltipIndicatorHtml,
    tooltipRow,
    tooltipShell,
} from "../components/evilcharts/ui/echarts-tooltip";
import { isChartCssColor } from "./chart-css";

it("renders chart titles, labels and values as literal text", () => {
    const row = tooltipRow({
        indicatorHtml: tooltipIndicatorHtml("revenue", 1),
        labelText: "Food & drinks",
        valueText: "< $100",
        dimmed: "",
    });
    const html = tooltipShell({
        label: "January < February",
        body: row,
        roundness: "md",
        variant: "default",
    });

    expect(html).toContain("January &lt; February");
    expect(html).toContain("Food &amp; drinks");
    expect(html).toContain("&lt; $100");
    expect(html).toContain("var(--color-revenue-0)");
    expect(tooltipIndicatorHtml("two words", 1)).toContain("currentColor");
});

it("keeps theme colors and accepts only color functions in chart declarations", () => {
    expect(isChartCssColor("oklch(0.62 0.2 24 / 80%)")).toBe(true);
    expect(isChartCssColor("var(--chart-2, #0066cc)")).toBe(true);
    expect(isChartCssColor("<a CSS block>")).toBe(false);
    expect(isChartCssColor("rgb(0 0 0); opacity: 0")).toBe(false);
});
