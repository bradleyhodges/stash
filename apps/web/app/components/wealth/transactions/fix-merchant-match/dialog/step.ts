import type { MotionProps } from "motion/react";

export const STEP_ANIMATE_CONFIG: MotionProps = {
    initial: { scale: 0.98, opacity: 0, height: "auto" },
    animate: { scale: 1, opacity: 1, height: "auto" },
    exit: { scale: 0.98, opacity: 0, height: "auto" },
    transition: { duration: 0.1, ease: "easeInOut" },
};
export const STEP_CLASSNAME = "space-y-4 px-5 py-4 sm:px-6";
