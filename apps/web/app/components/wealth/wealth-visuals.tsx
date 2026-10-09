import type { CSSProperties, ReactNode } from "react";
import styles from "./wealth-visuals.module.css";

export type VisualTone = "blue" | "green" | "amber" | "violet";
export const toneStyles: Record<VisualTone, { badge: string; fill: string }> = {
    blue: {
        badge: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
        fill: "bg-blue-500",
    },
    green: {
        badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
        fill: "bg-emerald-500",
    },
    amber: {
        badge: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        fill: "bg-amber-500",
    },
    violet: {
        badge: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300",
        fill: "bg-violet-500",
    },
};

export function ToneBadge({
    children,
    tone = "blue",
}: {
    children: ReactNode;
    tone?: VisualTone;
}) {
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-xs ${toneStyles[tone].badge}`}
        >
            {children}
        </span>
    );
}

/** Announce the exact value; animate only the decorative fill, never the number. */
export function ProgressTrack({
    value,
    label,
    tone = "blue",
}: {
    value: number;
    label: string;
    tone?: VisualTone;
}) {
    const bounded = Math.max(0, Math.min(100, value));
    return (
        <div
            role="progressbar"
            aria-label={label}
            aria-valuenow={Math.round(bounded)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 overflow-hidden rounded-full bg-kumo-tint"
        >
            <div
                className={`${styles.meterFill} h-full w-full rounded-full ${toneStyles[tone].fill}`}
                style={{ "--progress": bounded / 100 } as CSSProperties}
            />
        </div>
    );
}
