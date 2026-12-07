"use client";

import {
    AnimatePresence,
    useAnimate,
    usePresence,
    usePresenceData,
    useReducedMotion,
} from "motion/react";
import type { JSX } from "react";
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";

interface StepTransitionProps {
    step: number;
    direction: "forward" | "back";
    children: ReactNode;
}

/** Keeps the outgoing height until exit, then resizes before revealing the next step. */
export const StepTransition = ({
    step,
    direction,
    children,
}: StepTransitionProps): JSX.Element => {
    const container = useRef<HTMLDivElement>(null);

    return (
        <div ref={container} style={{ overflow: "hidden" }}>
            <AnimatePresence mode="wait" custom={direction}>
                <StepContent key={step} container={container}>
                    {children}
                </StepContent>
            </AnimatePresence>
        </div>
    );
};

/**
 * Coordinates entry and exit motion while keeping the height and interactive state in sync.
 *
 * @param props - The transition container and step content.
 */
const StepContent = ({
    container,
    children,
}: {
    container: RefObject<HTMLDivElement | null>;
    children: ReactNode;
}) => {
    const [scope, animate] = useAnimate<HTMLDivElement>();
    const [isPresent, safeToRemove] = usePresence();
    const direction: unknown = usePresenceData();
    const reducedMotion = useReducedMotion();

    useLayoutEffect(() => {
        const parent = container.current;
        const content = scope.current;
        if (!parent || !content) return;

        let cancelled = false;
        let animation: ReturnType<typeof animate> | undefined;
        const transition = {
            duration: reducedMotion ? 0 : 0.2,
            ease: "easeInOut" as const,
        };
        const offset = reducedMotion ? 0 : direction === "forward" ? 10 : -10;

        /**
         * Animates the departing or entering step without exposing controls during the swap.
         */
        const run = async (): Promise<void> => {
            if (!isPresent) {
                // Preserve the old box while AnimatePresence replaces its child.
                parent.style.height = `${parent.getBoundingClientRect().height}px`;
                animation = animate(
                    content,
                    {
                        opacity: 0,
                        filter: reducedMotion ? "blur(0px)" : "blur(5px)",
                        x: -offset,
                    },
                    transition,
                );
                await animation;
                if (!cancelled) safeToRemove?.();

                return;
            }

            // Only an outgoing step freezes the height; initial render stays immediate.
            if (parent.style.height && parent.style.height !== "auto") {
                content.inert = true;
                content.style.opacity = "0";
                content.style.filter = reducedMotion
                    ? "blur(0px)"
                    : "blur(5px)";
                content.style.transform = `translateX(${offset}px)`;
                animation = animate(
                    parent,
                    { height: content.getBoundingClientRect().height },
                    transition,
                );
                await animation;
                if (cancelled) return;

                animation = animate(
                    content,
                    { opacity: 1, filter: "blur(0px)", x: 0 },
                    transition,
                );
                await animation;
                if (cancelled) return;
            }

            // Restore natural sizing for validation messages and viewport changes.
            parent.style.height = "auto";
            content.inert = false;
        };

        void run();

        return () => {
            cancelled = true;
            animation?.stop();
        };
    }, [
        animate,
        container,
        direction,
        isPresent,
        reducedMotion,
        safeToRemove,
        scope,
    ]);

    return (
        <div ref={scope} inert={!isPresent} style={{ display: "flow-root" }}>
            {children}
        </div>
    );
};
