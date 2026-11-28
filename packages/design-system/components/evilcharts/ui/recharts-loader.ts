"use client";

import { use } from "react";

let rechartsPromise: Promise<typeof import("recharts")> | null = null;

/** Share the first lazy Recharts import across the chart adapters. */
export function loadRecharts(): Promise<typeof import("recharts")> {
    rechartsPromise ??= import("recharts");

    return rechartsPromise;
}

export function useRecharts() {
    return use(loadRecharts());
}
