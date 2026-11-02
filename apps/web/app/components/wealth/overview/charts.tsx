"use client";

import dynamic from "next/dynamic";

/**
 * Reserves a chart's space while its plotting library loads.
 *
 * Matching the final height prevents the page from shifting once the chart
 * arrives.
 *
 * @param props.className - Height utilities matching the rendered chart.
 */
const ChartPlaceholder = ({ className }: { className: string }) => (
    <div
        role="status"
        className={`flex w-full items-center justify-center rounded-lg bg-kumo-tint/40 text-sm text-kumo-subtle ${className}`}
    >
        Preparing chart…
    </div>
);

/** Recharts is loaded on the client only, outside the initial page bundle. */
export const NetWorthPlot = dynamic(
    () => import("./plots").then((module) => module.NetWorthPlot),
    {
        loading: () => <ChartPlaceholder className="h-56 sm:h-64" />,
        ssr: false,
    },
);

export const PacePlot = dynamic(
    () => import("./plots").then((module) => module.PacePlot),
    { loading: () => <ChartPlaceholder className="h-52" />, ssr: false },
);
