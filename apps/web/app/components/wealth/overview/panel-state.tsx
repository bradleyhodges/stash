"use client";

import { Button } from "@repo/design-system/components/button";
import { IconRefresh } from "@tabler/icons-react";
import type { JSX } from "react";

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
