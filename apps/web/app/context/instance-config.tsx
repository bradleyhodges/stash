"use client";

import { DisplayFormatProvider } from "@repo/design-system/components/time/display-format-provider";
import type { TimestampDisplayFormats } from "@repo/design-system/lib/time/format";
import { createContext, type ReactNode, useContext } from "react";

interface BrowserInstanceConfig extends TimestampDisplayFormats {
    brandfetchClientId: string;
    instanceName: string;
    currency: string;
}
const InstanceContext = createContext<BrowserInstanceConfig>({
    brandfetchClientId: "",
    instanceName: "Stash",
    currency: "AUD",
    dateFormat: "DD/MM/YYYY",
    timeFormat: "h:mm a",
});

/** Only deliberately public identity settings enter the browser component tree. */
export function InstanceConfigProvider({
    value,
    children,
}: {
    value: BrowserInstanceConfig;
    children: ReactNode;
}) {
    return (
        <InstanceContext value={value}>
            <DisplayFormatProvider value={value}>
                {children}
            </DisplayFormatProvider>
        </InstanceContext>
    );
}
export function useInstanceIdentity() {
    return useContext(InstanceContext);
}
