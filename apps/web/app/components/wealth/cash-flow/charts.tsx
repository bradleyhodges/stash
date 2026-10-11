"use client";

import dynamic from "next/dynamic";

function PlotLoading() {
    return (
        <div
            className="flex h-64 items-center justify-center text-kumo-subtle text-sm"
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
export const MoneySankey = dynamic(
    () => import("./plots").then((module) => module.MoneySankey),
    {
        loading: () => (
            <div className="hidden h-90 md:block">
                <PlotLoading />
            </div>
        ),
        ssr: false,
    },
);
