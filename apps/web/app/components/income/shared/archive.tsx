"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeCommand } from "@/lib/income/types";
import { EntryDialog } from "../../wealth/forms/entry-dialog";

export function ArchiveIncome({
    action,
    id,
    name,
}: {
    action: "employment.archive" | "rental.archive" | "rule.archive";
    id: string;
    name: string;
}) {
    const save = useIncomeCommand();
    return (
        <EntryDialog
            title="Archive record"
            description="Remove this record from your active configuration. Previously imported transactions remain available."
            trigger={<Button variant="ghost">Archive</Button>}
            submitLabel="Archive"
            onSubmit={(_, requestId) =>
                save({ action, id, requestId } as IncomeCommand)
            }
        >
            <p className="text-sm">{name}</p>
        </EntryDialog>
    );
}
