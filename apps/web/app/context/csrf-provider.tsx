"use client";

import type React from "react";
import { use, useMemo } from "react";

import { CsrfContext } from "./csrf-context";

export const CsrfProvider = ({
    children,
    csrfToken,
}: {
    children: React.ReactNode;
    csrfToken: string | null;
}) => {
    const value = useMemo(() => ({ csrfToken }), [csrfToken]);

    return (
        <CsrfContext.Provider value={value}>{children}</CsrfContext.Provider>
    );
};

export const useCsrf = () => {
    const context = use(CsrfContext);
    if (!context) throw new Error("useCsrf must be used within a CsrfProvider");

    return context;
};
