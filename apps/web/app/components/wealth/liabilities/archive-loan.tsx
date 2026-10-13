"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { IconArchive } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type { Liability } from "@/lib/wealth/types";
import { EntryDialog } from "../forms/entry-dialog";

export function ArchiveLoan({ loan }: { loan: Liability }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={`Archive ${loan.name}`}
            description="Remove this liability from current tracking. Recorded payments remain in its history. Clear any asset links before archiving."
            submitLabel="Archive liability"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Archive ${loan.name}`}
                    icon={<IconArchive className="size-4" />}
                />
            }
            onSubmit={(_, requestId) =>
                save({ action: "liability.archive", id: loan.id, requestId })
            }
        >
            <p className="text-sm">
                Remaining balance: {money(loan.currentBalance, loan.currency)}
            </p>
        </EntryDialog>
    );
}
