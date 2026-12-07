"use client";

import { DisplayFormatProvider } from "@repo/design-system/components/time/display-format-provider";
import type { TimestampDisplayFormats } from "@repo/design-system/lib/time/format";
import {
    createContext,
    type ReactElement,
    type ReactNode,
    useContext,
} from "react";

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
export const InstanceConfigProvider = ({
    value,
    children,
}: {
    value: BrowserInstanceConfig;
    children: ReactNode;
}): ReactElement => {
    return (
        <InstanceContext value={value}>
            <DisplayFormatProvider value={value}>
                {children}
            </DisplayFormatProvider>
        </InstanceContext>
    );
};

export const useInstanceIdentity = (): BrowserInstanceConfig =>
    useContext(InstanceContext);
