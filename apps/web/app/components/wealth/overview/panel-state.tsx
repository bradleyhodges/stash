"use client";

import { Button } from "@repo/design-system/components/button";
import { IconRefresh } from "@tabler/icons-react";
import type { JSX } from "react";
import { Skeleton } from "skullet/react";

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
}): JSX.Element => (
    <div role="status" className={className}>
        <Skeleton loading label={label}>
            <div className="space-y-4">
                {ROW_KEYS.slice(0, rows).map((key) => (
                    <div key={key} className="space-y-1">
                        <p className="text-sm font-medium">Monthly activity</p>

                        <p className="text-xs">
                            Activity for this reporting period
                        </p>
                    </div>
                ))}
            </div>
        </Skeleton>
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
}): JSX.Element => (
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
