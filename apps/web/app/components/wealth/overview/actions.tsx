"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconRefresh } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";

import { useOverview } from "./overview-provider";

export function OverviewActions() {
    const query = useOverview();
    const cache = useQueryClient();

    return (
        <Button
            variant="secondary"
            className="min-w-28 justify-center"
            loading={query.isFetching}
            icon={<IconRefresh className="size-4" />}
            onClick={() =>
                void Promise.all([
                    query.refetch(),
                    cache.invalidateQueries({
                        queryKey: ["transactions", "insights"],
                    }),
                    cache.invalidateQueries({ queryKey: ["budget-plan"] }),
                ])
            }
        >
            Refresh
        </Button>
    );
}
