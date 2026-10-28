"use client";

import { domAnimation, LazyMotion } from "motion/react";
import * as m from "motion/react-m";

/** Shared loading status with only the animation features it uses. */
export function ChartLoadingOverlay({
    reducedMotion,
}: {
    reducedMotion: boolean | null;
}) {
    return (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <LazyMotion features={domAnimation}>
                <m.div
                    initial={
                        reducedMotion ? false : { opacity: 0, scale: 0.92 }
                    }
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                    className="bg-background text-primary flex items-center justify-center gap-2 rounded-md border px-2 py-0.5 text-sm"
                >
                    <div className="border-border border-t-primary h-3 w-3 animate-spin rounded-full border" />
                    <span>Loading</span>
                </m.div>
            </LazyMotion>
        </div>
    );
}
