import type { ReactElement, ReactNode } from "react";
import { Skeleton, SkeletonBox } from "skullet/react";

// Skullet 0.0.3 derives a persistent key from the URL and markup if id is omitted.
// An empty key skips both lookup and storage, including across account changes.
export const TRANSIENT_SHAPE_ID = "";

/**
 * Measures a non-interactive sample only while its source is pending.
 * Unmounting the sample leaves live tables and forms free of measurement observers.
 */
export const Loading = ({
    label,
    className,
    children,
}: {
    label: string;
    className?: string;
    children: ReactNode;
}): ReactElement => (
    <div role="status" className={className}>
        <Skeleton loading id={TRANSIENT_SHAPE_ID} label={label}>
            {children}
        </Skeleton>
    </div>
);

/** Reserve the renderer's final dimensions without mounting a chart for measurement. */
export const ChartLoading = ({
    className,
    round = false,
}: {
    className: string;
    round?: boolean;
}): ReactElement => (
    <div role="status" className={className}>
        <span className="sr-only">Preparing chart…</span>

        <SkeletonBox
            width="100%"
            height="100%"
            radius={round ? "50%" : "var(--radius)"}
        />
    </div>
);
