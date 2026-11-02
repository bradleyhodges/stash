"use client";

import { use } from "react";

let rechartsPromise: Promise<typeof import("recharts")> | null = null;

function loadRecharts() {
    rechartsPromise ??= import("recharts");

    return rechartsPromise;
}

export function useRecharts() {
    return use(loadRecharts());
}
