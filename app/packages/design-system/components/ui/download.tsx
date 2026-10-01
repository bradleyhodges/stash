"use client";

import { cn } from "@repo/design-system/lib/utils";
import type { Variants } from "motion/react";
import { m, useAnimation } from "motion/react";
import type { HTMLAttributes, Ref } from "react";
import { useCallback, useImperativeHandle, useRef } from "react";

export interface DownloadIconHandle {
    startAnimation: () => void;
    stopAnimation: () => void;
}

interface DownloadIconProps extends HTMLAttributes<HTMLDivElement> {
    size?: number;
}

const ARROW_VARIANTS: Variants = {
    normal: { y: 0 },
    animate: {
        y: 2,
        transition: {
            type: "spring",
            stiffness: 200,
            damping: 10,
            mass: 1,
        },
    },
};

const DownloadIcon = Object.assign(
    ({
        onMouseEnter,
        onMouseLeave,
        className,
        size = 28,
        ref,
        ...props
    }: DownloadIconProps & { ref?: Ref<DownloadIconHandle> }) => {
        const controls = useAnimation();
        const isControlledRef = useRef(false);

        useImperativeHandle(ref, () => {
            isControlledRef.current = true;

            return {
                startAnimation: () => controls.start("animate"),
                stopAnimation: () => controls.start("normal"),
            };
        });

        const handleMouseEnter = useCallback(
            (e: React.MouseEvent<HTMLDivElement>) => {
                if (isControlledRef.current) {
                    onMouseEnter?.(e);
                } else {
                    controls.start("animate");
                }
            },
            [controls, onMouseEnter],
        );

        const handleMouseLeave = useCallback(
            (e: React.MouseEvent<HTMLDivElement>) => {
                if (isControlledRef.current) {
                    onMouseLeave?.(e);
                } else {
                    controls.start("normal");
                }
            },
            [controls, onMouseLeave],
        );

        return (
            <div
                className={cn(className)}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
                {...props}
            >
                <svg
                    fill="none"
                    height={size}
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    width={size}
                    xmlns="http://www.w3.org/2000/svg"
                >
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <m.g animate={controls} variants={ARROW_VARIANTS}>
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" x2="12" y1="15" y2="3" />
                    </m.g>
                </svg>
            </div>
        );
    },
    { displayName: "DownloadIcon" },
);

export { DownloadIcon };
