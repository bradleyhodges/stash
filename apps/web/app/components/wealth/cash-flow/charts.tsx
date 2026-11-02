"use client";

import dynamic from "next/dynamic";

function PlotLoading() {
    return (
        <div
            className="flex h-64 items-center justify-center text-sm text-kumo-subtle"
            role="status"
        >
            Preparing chart…
        </div>
    );
}

export const CashFlowTrend = dynamic(
    () => import("./plots").then((module) => module.CashFlowTrend),
    { loading: PlotLoading, ssr: false },
);
export const SpendingRing = dynamic(
    () => import("./plots").then((module) => module.SpendingRing),
    { loading: () => <div className="mx-auto h-48 w-48" />, ssr: false },
);
