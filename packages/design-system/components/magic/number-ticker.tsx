"use client";

import { cn } from "@repo/design-system/lib/utils";
import { useInView, useMotionValueEvent, useSpring } from "motion/react";
import {
    type ComponentPropsWithoutRef,
    useEffect,
    useMemo,
    useRef,
} from "react";

interface NumberTickerProps extends ComponentPropsWithoutRef<"span"> {
    value: number | string;
    startValue?: number | string;
    direction?: "up" | "down";
    delay?: number;
    decimalPlaces?: number;
    minimumIntegerDigits?: number;
}

/** Animates a numeric value after it enters view and releases its listener on unmount. */
export const NumberTicker = ({
    value,
    startValue = 0,
    direction = "up",
    delay = 0,
    className,
    decimalPlaces = 0,
    minimumIntegerDigits = 1,
    ...props
}: NumberTickerProps) => {
    const ref = useRef<HTMLSpanElement>(null);
    const initial = useRef(
        Number(direction === "down" ? value : startValue),
    ).current;
    const target = Number(direction === "down" ? startValue : value);
    const springValue = useSpring(initial, {
        damping: 60,
        stiffness: 100,
    });
    const isInView = useInView(ref, { once: true, margin: "0px" });

    const formatter = useMemo(
        () =>
            new Intl.NumberFormat("en-US", {
                minimumIntegerDigits,
                minimumFractionDigits: decimalPlaces,
                maximumFractionDigits: decimalPlaces,
            }),
        [decimalPlaces, minimumIntegerDigits],
    );

    useMotionValueEvent(springValue, "change", (latest) => {
        if (ref.current) ref.current.textContent = formatter.format(latest);
    });

    useEffect(() => {
        if (!isInView) return;
        const timer = setTimeout(() => springValue.set(target), delay * 1000);
        return () => clearTimeout(timer);
    }, [delay, isInView, springValue, target]);

    return (
        <span
            ref={ref}
            className={cn(
                "inline-block tracking-wider text-black tabular-nums dark:text-white",
                className,
            )}
            {...props}
        >
            {formatter.format(initial)}
        </span>
    );
};
