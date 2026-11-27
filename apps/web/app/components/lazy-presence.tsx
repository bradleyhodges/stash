"use client";

import { AnimatePresence, domAnimation, LazyMotion } from "framer-motion";
import type { ComponentProps, ReactElement } from "react";

/** Supplies entrance and exit animations to lightweight Motion elements. */
export const LazyPresence = (
    props: ComponentProps<typeof AnimatePresence>,
): ReactElement => (
    <LazyMotion features={domAnimation}>
        <AnimatePresence {...props} />
    </LazyMotion>
);
