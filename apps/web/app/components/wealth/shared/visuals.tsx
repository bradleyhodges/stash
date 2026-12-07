import { Progress } from "@repo/design-system/components/progress";
import { cn } from "@repo/design-system/lib/utils";
import type { CSSProperties, JSX, ReactNode } from "react";
import type { VisualTone } from "./visual-tones";
import { TONE_STYLES } from "./visual-tones";

export type { VisualTone } from "./visual-tones";

export const ToneBadge = ({
    children,
    tone = "blue",
}: {
    children: ReactNode;
    tone?: VisualTone;
}): JSX.Element => (
    <span
        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${TONE_STYLES[tone].badge}`}
    >
        {children}
    </span>
);

/** Announce the exact value; animate only the decorative fill, never the number. */
export const ProgressTrack = ({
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
}): JSX.Element => {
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
                    "--indicator-fill": `var(--${TONE_STYLES[tone].fill?.replace("bg-", "color-")})`,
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
};
