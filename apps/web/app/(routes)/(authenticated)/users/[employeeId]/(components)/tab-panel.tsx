"use client";

import { TabsContent } from "@repo/design-system/components/ui/tabs";
import { cn } from "@repo/design-system/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useMemo } from "react";
import { useTabTransition } from "./tab-controller";
import { panelVariants } from "./tab-motion";
import type { TabValue } from "./tabs";

/**
 * Radix drops an inactive panel from the tree the moment the value changes,
 * which leaves nothing behind to animate out. Force mounting hands presence over
 * to `AnimatePresence` while keeping the `role`, `id` and `aria-labelledby`
 * wiring that pairs the panel with its trigger.
 */
const MotionTabsContent = motion.create(TabsContent);

const PANEL_CLASSES = "content w-full px-6 py-16 2xl:px-8";

/**
 * Frames the panels. Positioned, because the outgoing panel is lifted out of
 * flow so the incoming one can take its place immediately, and clipped on the
 * horizontal axis so neither panel can widen the page as it travels.
 */
export const TabPanels = ({
    children,
    className,
}: {
    children: React.ReactNode;
    className?: string;
}) => (
    <div className={cn("relative isolate overflow-x-clip", className)}>
        {children}
    </div>
);

export const TabPanel = ({
    value,
    children,
    className,
}: {
    value: TabValue;
    children: React.ReactNode;
    className?: string;
}) => {
    const { value: selected, direction } = useTabTransition();
    const reduceMotion = useReducedMotion();
    const variants = useMemo(
        () => panelVariants(reduceMotion ?? false),
        [reduceMotion],
    );

    return (
        // `initial={false}` keeps the cascade off the first paint: the panel is
        // server rendered at rest instead of arriving blurred and invisible,
        // waiting on hydration to become readable.
        <AnimatePresence custom={direction} initial={false} mode="popLayout">
            {selected === value && (
                <MotionTabsContent
                    key={value}
                    value={value}
                    forceMount
                    custom={direction}
                    variants={variants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className={cn(PANEL_CLASSES, className)}
                >
                    {children}
                </MotionTabsContent>
            )}
        </AnimatePresence>
    );
};
