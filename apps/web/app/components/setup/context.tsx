"use client";

import { createContext, useContext } from "react";
import type { useSetupProvision } from "@/lib/setup/use-provision";

type SetupSession = ReturnType<typeof useSetupProvision>;

export const SetupContext = createContext<SetupSession | null>(null);

/**
 * Reads the provision session shared by setup steps.
 *
 * @returns The current setup session.
 *
 * @throws If called outside the setup provider.
 */
export const useSetup = (): SetupSession => {
    const value = useContext(SetupContext);
    if (!value) throw new Error("Setup context required");

    return value;
};
