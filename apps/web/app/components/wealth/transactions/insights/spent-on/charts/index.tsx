"use client";

import dynamic from "next/dynamic";
import { ChartLoading } from "@/app/components/loading";

export const CashFlowTrend = dynamic(
    () => import("./cash-flow").then((module) => module.CashFlowTrend),
    { loading: () => <ChartLoading className="h-64" />, ssr: false },
);

// Keep the pie renderer out of selections with no spending
export const SpendingRing = dynamic(() => import("./spending"), {
    loading: () => <ChartLoading className="size-44 shrink-0" round />,
    ssr: false,
});
