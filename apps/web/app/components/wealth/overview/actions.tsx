"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconRefresh } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useWealthCommand } from "@/lib/wealth/client";
import { dateLabel, money } from "@/lib/wealth/format";
import { EntryDialog } from "../forms/entry-dialog";
import { today } from "../forms/values";
import { useOverview } from "./overview-provider";

export function OverviewActions() {
    const query = useOverview();
    const save = useWealthCommand();
    const cache = useQueryClient();
    const data = query.data;
    return (
        <>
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
                    ])
                }
            >
                Refresh
            </Button>
            {data && (
                <EntryDialog
                    title="Record snapshot"
                    description="Save today’s current balances as a point in your net-worth history. A snapshot is a record of values now, not a reconstruction of the past."
                    onSubmit={(_, requestId) =>
                        save({
                            action: "snapshot.create",
                            date: today(),
                            requestId,
                        })
                    }
                >
                    <p className="text-sm">
                        Recorded on {dateLabel(today())}. Your current net worth
                        is {money(data.summary.netWorth)}.
                    </p>
                </EntryDialog>
            )}
        </>
    );
}
