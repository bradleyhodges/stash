"use client";

import { Button } from "@repo/design-system/components/button";
import { IconRefresh } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { Loading } from "../../loading";
import { WorkspaceSample } from "../../loading/records";
import { Notice } from "./notice";

/** A failed background refresh must remain visible without discarding usable cached records. */
export const RefreshNotice = ({
    error,
    retry,
    isFetching = false,
}: {
    error?: Error | null;
    retry: () => void;
    isFetching?: boolean;
}): JSX.Element | null => {
    if (!error) return null;

    return (
        <Notice role="alert">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <p>
                    The latest update couldn't be loaded. Showing your last
                    loaded information.
                </p>

                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isFetching}
                    onClick={retry}
                    icon={<IconRefresh className="size-4" />}
                >
                    {isFetching ? "Updating…" : "Retry update"}
                </Button>
            </div>
        </Notice>
    );
};

/** Show a retry on first-load failure, or measure the nearest panel's sample while waiting. */
export const LoadState = ({
    error,
    retry,
    label = "Loading your financial information…",
    children,
}: {
    error?: Error | null;
    retry: () => void;
    label?: string;
    children?: ReactNode;
}): JSX.Element => {
    if (error)
        return (
            <div role="alert" className="space-y-4 py-10">
                <h2 className="font-medium">
                    Your financial information couldn't be loaded
                </h2>

                <Button
                    variant="secondary"
                    onClick={retry}
                    icon={<IconRefresh className="size-4" />}
                >
                    Try again
                </Button>
            </div>
        );

    return <Loading label={label}>{children ?? <WorkspaceSample />}</Loading>;
};
