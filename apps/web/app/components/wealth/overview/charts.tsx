"use client";

import dynamic from "next/dynamic";
import { ChartLoading } from "../../loading";

/** Recharts is loaded on the client only, outside the initial page bundle. */
export const NetWorthPlot = dynamic(
    () => import("./plots").then((module) => module.NetWorthPlot),
    {
        loading: () => <ChartLoading className="h-56 sm:h-64" />,
        ssr: false,
    },
);

export const PacePlot = dynamic(
    () => import("./plots").then((module) => module.PacePlot),
    { loading: () => <ChartLoading className="h-52" />, ssr: false },
);
