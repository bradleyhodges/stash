"use client";

import { cn } from "@repo/design-system/lib/utils";
import { m } from "motion/react";
import { Crimson_Pro as CrimsonPro } from "next/font/google";
import { type ReactElement, useEffect, useState } from "react";

import { LazyPresence } from "@/app/components/lazy-presence";

import { MONEY_QUOTES } from "../quotes";

// The desktop quote is hidden on mobile, where the font need not be fetched
const crimsonPro = CrimsonPro({
    subsets: ["latin"],
    weight: ["400", "500", "600", "700", "800", "900"],
    style: ["normal", "italic"],
    display: "swap",
    preload: false,
    variable: "--font-crimson-pro",
});

/**
 * Selects a quote after hydration and fades it into the desktop sign-in panel.
 *
 * @param props - Optional classes applied to the quote.
 * @returns The animated quote once selected, or null before hydration.
 */
export const RandomQuote = ({
    className,
}: {
    className?: string;
}): ReactElement | null => {
    const [quote, setQuote] = useState<string | null>(null);

    // Keep the first client render identical to the server render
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
                    crimsonPro.className,
                    className,
                )}
            >
                {quote}
            </m.p>
        </LazyPresence>
    );
};
