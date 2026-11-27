"use client";

import { AnimatePresence, domAnimation, LazyMotion } from "framer-motion";
import type { ComponentProps, ReactElement } from "react";

/** Supplies entrance and exit animations to lightweight Motion elements. */
export const LazyPresence = ({
    features = domAnimation,
    ...props
}: ComponentProps<typeof AnimatePresence> &
    Pick<
        Partial<ComponentProps<typeof LazyMotion>>,
        "features"
    >): ReactElement => (
    <LazyMotion features={features}>
        <AnimatePresence {...props} />
    </LazyMotion>
);
