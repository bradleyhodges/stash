"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const getServerSnapshot = () => false;

/** Detect a browser capability after hydration without changing the initial HTML. */
export function useBrowserCapability(getSnapshot: () => boolean): boolean {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
