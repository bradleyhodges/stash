"use client";

import type { RoutedEntry } from "@repo/database/budget/allocation-types";

import { money } from "@/lib/wealth/format";

import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { useBudgetEditor } from "./plan-provider";

export function ArchiveBudgetItemDialog({
    entry,
    ...control
}: {
    entry: RoutedEntry;
} & Pick<EntryDialogControl, "handle" | "finalFocus">) {
    const editor = useBudgetEditor();
    if (entry.source !== "budget" || !entry.budget) return null;

    return (
        <EntryDialog
            {...control}
            title={`Archive ${entry.name}`}
            description="Remove this item from your budget draft, then save the budget to apply. Past bank transactions are unchanged."
            submitLabel="Archive item"
            buttonStyle="destructive"
            successMessage="Removed from your draft. Save the budget to archive it."
            onSubmit={async () => editor.archiveItem(entry.id)}
        >
            <p className="text-sm">
                {money(entry.amount, entry.currency)} / {entry.frequency}
            </p>
        </EntryDialog>
    );
}
