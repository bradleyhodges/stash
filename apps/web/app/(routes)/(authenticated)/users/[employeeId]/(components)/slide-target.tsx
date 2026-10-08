"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useMemo } from "react";
import { cardVariants } from "./tab-motion";

/**
 * A card that takes part in the tab transition cascade.
 *
 * `candidate` is the card's place in the reading order - down each column, then
 * across to the next - and decides how far into the cascade it moves. Numbering
 * them by hand rather than counting children keeps the order stable across the
 * responsive column layout, where the tree order and the visual order are the
 * same but the row a card lands on is not.
 */
export const SlideTarget = ({
    children,
    candidate,
}: {
    children: React.ReactNode;
    candidate: number;
}) => {
    const reduceMotion = useReducedMotion();
    const variants = useMemo(
        () => cardVariants(candidate, reduceMotion ?? false),
        [candidate, reduceMotion],
    );

    return (
        <motion.div
            variants={variants}
            initial="initial"
            animate="animate"
            exit="exit"
        >
            {children}
        </motion.div>
    );
};
