"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import { IconRefresh } from "@tabler/icons-react";

/** Stable keys for placeholder rows, which have no identity of their own. */
const ROW_KEYS = ["first", "second", "third", "fourth", "fifth", "sixth"];

/**
 * Placeholder rows for a panel whose data is still loading.
 *
 * One status is announced for the whole panel; the bars themselves are hidden
 * from assistive technology.
 *
 * @param props.label - What is loading, announced to screen readers.
 * @param props.rows - The number of placeholder rows, up to six.
 * @param props.className - Additional layout classes.
 */
export const PanelSkeleton = ({
    label,
    rows = 3,
    className,
}: {
    label: string;
    rows?: number;
    className?: string;
}) => (
    <div role="status" className={cn("space-y-4", className)}>
        <span className="sr-only">{label}</span>
        {ROW_KEYS.slice(0, rows).map((key) => (
            <div key={key} aria-hidden="true" className="space-y-2">
                <div className="h-3.5 w-2/5 rounded bg-kumo-tint motion-safe:animate-pulse" />
                <div className="h-3 w-4/5 rounded bg-kumo-tint motion-safe:animate-pulse" />
            </div>
        ))}
    </div>
);

/**
 * Explains that one panel could not load, without hiding the rest of the page.
 *
 * @param props.message - What could not be loaded.
 * @param props.retry - Retries the failed request.
 * @param props.retrying - Whether a retry is already in flight.
 */
export const PanelError = ({
    message,
    retry,
    retrying = false,
}: {
    message: string;
    retry: () => void;
    retrying?: boolean;
}) => (
    <div
        role="alert"
        className="flex flex-col items-start gap-3 rounded-lg bg-kumo-tint/40 p-4 text-sm"
    >
        <p className="text-kumo-subtle">{message}</p>
        <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={retrying}
            icon={<IconRefresh className="size-4" />}
            onClick={retry}
        >
            Try again
        </Button>
    </div>
);
