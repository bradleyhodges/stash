"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconRefresh } from "@tabler/icons-react";
import { WorkspaceSkeleton } from "../workspace-skeleton";

export function LoadState({
    error,
    retry,
}: {
    error?: Error | null;
    retry: () => void;
}) {
    if (error)
        return (
            <div role="alert" className="space-y-4 py-10">
                <h2 className="font-medium">
                    Your financial information couldn’t be loaded
                </h2>
                <p className="text-kumo-subtle text-sm">{error.message}</p>
                <Button
                    variant="secondary"
                    onClick={retry}
                    icon={<IconRefresh className="size-4" />}
                >
                    Try again
                </Button>
            </div>
        );
    return <WorkspaceSkeleton />;
}
