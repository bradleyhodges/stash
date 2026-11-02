"use client";

import { createContext, type ReactNode, useContext } from "react";

import type { TimestampDisplayFormats } from "../../lib/time/format";

const DisplayFormatContext = createContext<TimestampDisplayFormats | undefined>(
    undefined,
);

/** Keep each application's display settings scoped to its rendered tree. */
export function DisplayFormatProvider({
    value,
    children,
}: {
    value: TimestampDisplayFormats;
    children: ReactNode;
}) {
    return (
        <DisplayFormatContext value={value}>{children}</DisplayFormatContext>
    );
}

export const useDisplayFormats = () => useContext(DisplayFormatContext);
