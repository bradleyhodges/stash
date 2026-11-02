"use client";
import { createContext, useContext } from "react";

import type { useSetupProvision } from "@/lib/setup/use-provision";

export const SetupContext = createContext<ReturnType<
    typeof useSetupProvision
> | null>(null);
export function useSetup() {
    const value = useContext(SetupContext);
    if (!value) throw new Error("Setup context required");

    return value;
}
