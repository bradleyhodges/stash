"use client";

import type React from "react";
import { use, useMemo } from "react";
import { type Quote, QuoteContext } from "./quote-context-value";

export type { Quote } from "./quote-context-value";

export const QuoteProvider = ({
    children,
    quoteId,
    quote,
}: {
    children: React.ReactNode;
    quoteId: string | null;
    quote: Quote | null;
}) => {
    const value = useMemo(() => ({ quoteId, quote }), [quoteId, quote]);

    return (
        <QuoteContext.Provider value={value}>{children}</QuoteContext.Provider>
    );
};

export const useQuote = () => {
    const context = use(QuoteContext);
    if (!context)
        throw new Error("useQuote must be used within a QuoteProvider");

    return context as {
        quoteId: string;
        quote: Quote;
    };
};
