"use client";

import { type ReactElement, type ReactNode, use, useMemo } from "react";
import { CsrfContext, type CsrfContextValue } from "./csrf-context";

export const CsrfProvider = ({
    children,
    csrfToken,
}: CsrfContextValue & { children: ReactNode }): ReactElement => {
    const value = useMemo(() => ({ csrfToken }), [csrfToken]);

    return (
        <CsrfContext.Provider value={value}>{children}</CsrfContext.Provider>
    );
};

export const useCsrf = (): CsrfContextValue => {
    const context = use(CsrfContext);
    if (!context) throw new Error("useCsrf must be used within a CsrfProvider");

    return context;
};
