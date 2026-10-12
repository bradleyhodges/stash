import { Progress } from "@repo/design-system/components/progress";
import { cn } from "@repo/design-system/lib/utils";
import type { CSSProperties, ReactNode } from "react";

export type VisualTone = "blue" | "green" | "optimism" | "amber" | "red";
export const toneStyles: Record<VisualTone, { badge: string; fill: string }> = {
    red: {
        badge: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300",
        fill: "bg-red-600",
    },
    blue: {
        badge: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
        fill: "bg-primary",
    },
    green: {
        badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
        fill: "bg-emerald-500",
    },
    optimism: {
        badge: "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300",
        fill: "bg-green-600",
    },
    amber: {
        badge: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        fill: "bg-amber-500",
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
    trackColor = "kumo-tint",
    className,
}: {
    value: number;
    label: string;
    tone?: VisualTone;
    trackColor?: string;
    className?: string;
}) {
    const bounded = Math.max(0, Math.min(100, value));

    return (
        <Progress
            value={bounded}
            className={cn(
                "h-2 overflow-hidden rounded-full bg-kumo-tint **:data-[slot='progress-indicator']:rounded-full **:data-[slot='progress-indicator']:bg-(--indicator-fill) **:data-[slot='progress-track']:bg-(--track-fill)",
                className,
            )}
            style={
                {
                    "--indicator-fill": `var(--${toneStyles[tone].fill?.replace("bg-", "color-")})`,
                    "--track-fill":
                        trackColor?.includes("bg-") ||
                        /^\w+-\w+$/.test(trackColor)
                            ? `var(--${trackColor?.replace("bg-", "color-")})`
                            : trackColor,
                } as CSSProperties
            }
            aria-label={label}
        />
    );
}
