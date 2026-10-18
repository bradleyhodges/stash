"use client";

import { cn } from "@repo/design-system/lib/utils";
import { AnimatePresence, LazyMotion, domAnimation } from "framer-motion";
import * as m from "framer-motion/m";
import type React from "react";
import { useEffect, useState } from "react";

export const VanishingInputPlaceholder = ({
    placeholders,
    interval = 5000,
    className,
    children,
}: {
    placeholders?: string[];
    interval?: number;
    className?: string;
    children?: React.ReactNode;
}) => {
    const [index, setIndex] = useState(0);

    useEffect(() => {
        if (!placeholders?.length) return;

        const intervalId = setInterval(() => {
            setIndex((prevIndex) => (prevIndex + 1) % placeholders.length);
        }, interval);

        return () => clearInterval(intervalId);
    }, [placeholders, interval]);

    if (!placeholders?.length) return children;

    return (
        <div className="group/placeholder relative h-auto">
            <LazyMotion features={domAnimation}>
                <AnimatePresence mode="wait">
                    <m.div
                        key={index}
                        initial={{
                            opacity: 0,
                            filter: "blur(10px)",
                            x: -15,
                        }}
                        animate={{
                            opacity: 1,
                            filter: "blur(0px)",
                            x: 0,
                        }}
                        exit={{
                            opacity: 0,
                            filter: "blur(10px)",
                            x: 15,
                        }}
                        transition={{
                            duration: 0.3,
                        }}
                        className={cn(
                            "pointer-events-none absolute inset-y-0 left-3 z-10 flex h-full items-center text-gray-400 has-[+_input:not(:placeholder-shown)]:hidden",
                            // "group-focus-within/placeholder:hidden group-focus/placeholder:hidden",
                            className,
                        )}
                        variants={{
                            hidden: { opacity: 0 },
                            visible: { opacity: 1 },
                        }}
                    >
                        {placeholders[index % placeholders.length]}
                    </m.div>
                </AnimatePresence>
            </LazyMotion>

            {children}
        </div>
    );
};
