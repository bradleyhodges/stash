export type VisualTone = "blue" | "green" | "optimism" | "amber" | "red";

export const TONE_STYLES: Record<
    VisualTone,
    { badge: string; fill: string; border: string }
> = {
    red: {
        badge: "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300",
        fill: "bg-red-600",
        border: "border-red-600/20",
    },
    blue: {
        badge: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
        fill: "bg-primary",
        border: "border-blue-600/20",
    },
    green: {
        badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
        fill: "bg-emerald-500",
        border: "border-emerald-600/20",
    },
    optimism: {
        badge: "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300",
        fill: "bg-green-600",
        border: "border-green-600/20",
    },
    amber: {
        badge: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
        fill: "bg-amber-500",
        border: "border-amber-600/20",
    },
};
