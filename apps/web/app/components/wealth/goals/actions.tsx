"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconArchive } from "@tabler/icons-react";

import { useWealthCommand } from "@/lib/wealth/client";
import type { Goal } from "@/lib/wealth/types";

import { EntryDialog } from "../forms/entry-dialog";
import { GoalDialog } from "./dialog";

export function GoalActions({ goal }: { goal: Goal }) {
    const save = useWealthCommand();

    return (
        <>
            <GoalDialog goal={goal} />
            <EntryDialog
                title={`Archive ${goal.name}`}
                description="Remove this goal from your active list. Your bank balances are unchanged."
                submitLabel="Archive goal"
                trigger={
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Archive ${goal.name}`}
                        icon={<IconArchive className="size-4" />}
                    />
                }
                onSubmit={(_, requestId) =>
                    save({ action: "goal.archive", id: goal.id, requestId })
                }
            >
                <p className="text-sm">{goal.name}</p>
            </EntryDialog>
        </>
    );
}
