"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import { useIncomeCommand } from "@/lib/income/client";
import type { IncomeCommand } from "@/lib/income/types";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../wealth/forms/entry-dialog";

export function ArchiveIncome({
    action,
    id,
    name,
    trigger,
    ...dialogControl
}: {
    action: "employment.archive" | "rental.archive" | "rule.archive";
    id: string;
    name: string;
    trigger?: ReactElement;
} & EntryDialogControl) {
    const save = useIncomeCommand();

    return (
        <EntryDialog
            {...dialogControl}
            title="Archive record"
            description="Remove this record from your active configuration. Previously imported transactions remain available."
            trigger={trigger ?? <Button variant="ghost">Archive</Button>}
            submitLabel="Archive"
            onSubmit={(_, requestId) =>
                save({ action, id, requestId } as IncomeCommand)
            }
        >
            <p className="text-sm">{name}</p>
        </EntryDialog>
    );
}
