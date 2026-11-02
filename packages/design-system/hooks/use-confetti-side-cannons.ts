"use client";

import confetti from "canvas-confetti";
import { useCallback } from "react";

export const useConfettiSideCannons = ({
    duration = 3000,
    colors = ["#a786ff", "#fd8bbc", "#eca184", "#f8deb1", "#114df7"],
    onAnimationEnd,
}: {
    duration?: number;
    colors?: string[];
    onAnimationEnd?: () => void;
}) => {
    return useCallback(() => {
        const end = Date.now() + duration;

        const frame = () => {
            if (Date.now() > end) {
                onAnimationEnd?.();
                return;
            }

            confetti({
                particleCount: 2,
                angle: 60,
                spread: 55,
                startVelocity: 60,
                origin: { x: 0, y: 0.5 },
                colors: colors,
            });
            confetti({
                particleCount: 2,
                angle: 120,
                spread: 55,
                startVelocity: 60,
                origin: { x: 1, y: 0.5 },
                colors: colors,
            });

            requestAnimationFrame(frame);
        };

        frame();
    }, [duration, colors, onAnimationEnd]);
};
