"use client";

import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { m } from "framer-motion";
import { useEffect, useState } from "react";

import { LazyPresence } from "@/app/components/lazy-presence";

import { MONEY_QUOTES } from "../quotes";

export const RandomQuote = ({ className }: { className?: string }) => {
    const [quote, setQuote] = useState<string | null>(null);

    useEffect(() => {
        setQuote(MONEY_QUOTES[Math.floor(Math.random() * MONEY_QUOTES.length)]);
    }, [setQuote]);

    if (!quote) return null;

    return (
        <LazyPresence>
            <m.p
                initial={{ opacity: 0, filter: "blur(10px)", y: 2 }}
                animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
                exit={{ opacity: 0, filter: "blur(10px)", y: -2 }}
                transition={{ duration: 0.7, ease: "easeInOut", delay: 0.5 }}
                className={cn(
                    "inline-block w-fit max-w-xs text-center text-[19px] leading-5 text-pretty text-slate-950/90 italic dark:text-white/60",
                    font.crimsonPro.className,
                    className,
                )}
            >
                {quote}
            </m.p>
        </LazyPresence>
    );
};
