"use client";

import dynamic from "next/dynamic";
import type { ReactElement } from "react";

/** Reserve the plot height while the browser loads ECharts. */
const PlotLoading = (): ReactElement => (
    <div
        className="flex h-64 items-center justify-center text-sm text-kumo-subtle"
        role="status"
    >
        Preparing chart…
    </div>
);

export const CashFlowTrend = dynamic(
    () => import("./cash-flow").then((module) => module.CashFlowTrend),
    { loading: PlotLoading, ssr: false },
);

// Keep the pie renderer out of selections with no spending
export const SpendingRing = dynamic(() => import("./spending"), {
    loading: () => <div className="size-44 shrink-0" aria-hidden="true" />,
    ssr: false,
});
