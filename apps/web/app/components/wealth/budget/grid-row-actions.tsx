"use client";

import { Button } from "@repo/design-system/components/button";
import { createDialogHandle } from "@repo/design-system/components/dialog";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import type { RoutedEntry } from "@repo/shared/budget/allocation-types";
import { IconArchive, IconDots, IconPencil } from "@tabler/icons-react";
import type { JSX } from "react";
import { useId, useRef, useState } from "react";
import { ArchiveBudgetItemDialog } from "./archive-item-dialog";
import { BudgetItemDialog } from "./item-dialog";
import { useBudgetEditor } from "./plan-provider";

const SOURCE_SETTINGS = {
    employment: "Income",
    rental: "Income",
    liability: "Liabilities",
    budget: "Budget",
} satisfies Record<RoutedEntry["source"], string>;

/** Dialogs live outside the menu so closing it cannot unmount the active form. */
export const BudgetGridRowActions = ({
    entry,
}: {
    entry: RoutedEntry;
}): JSX.Element => {
    const editor = useBudgetEditor();
    const actionTrigger = useRef<HTMLButtonElement>(null);
    const archiveHelpId = useId();
    const [editDialog] = useState(() => createDialogHandle());
    const [archiveDialog] = useState(() => createDialogHandle());
    const canArchive = entry.source === "budget" && Boolean(entry.budget);
    const archiveReason = `Archive this item in the ${SOURCE_SETTINGS[entry.source]} settings.`;

    return (
        <div className="flex items-center gap-1">
            <DropdownMenu>
                <DropdownMenuTrigger
                    ref={actionTrigger}
                    disabled={editor.saving || editor.savingColumns}
                    aria-label={`Actions for ${entry.name}`}
                    render={
                        <Button
                            variant="secondary"
                            className="h-8! min-h-[unset]! w-auto!"
                        />
                    }
                >
                    <IconDots
                        stroke={3}
                        aria-hidden="true"
                        className="size-5 shrink-0 opacity-60"
                    />
                </DropdownMenuTrigger>

                <DropdownMenuContent
                    side="top"
                    align="end"
                    className="w-fit min-w-42"
                >
                    <DropdownMenuItem onClick={() => editDialog.open(null)}>
                        <IconPencil aria-hidden="true" className="size-4" />
                        Modify
                    </DropdownMenuItem>

                    <DropdownMenuSeparator />

                    {canArchive ? (
                        <DropdownMenuItem
                            variant="destructive"
                            onClick={() => archiveDialog.open(null)}
                        >
                            <IconArchive
                                aria-hidden="true"
                                className="size-4"
                            />
                            Archive
                        </DropdownMenuItem>
                    ) : (
                        <Tooltip>
                            <TooltipTrigger
                                delay={150}
                                render={
                                    <DropdownMenuItem
                                        disabled
                                        closeOnClick={false}
                                        aria-describedby={archiveHelpId}
                                        className="cursor-not-allowed data-disabled:pointer-events-auto!"
                                    />
                                }
                            >
                                <IconArchive
                                    aria-hidden="true"
                                    className="size-4"
                                />
                                Archive
                            </TooltipTrigger>

                            <TooltipContent
                                id={archiveHelpId}
                                role="tooltip"
                                side="left"
                            >
                                {archiveReason}
                            </TooltipContent>
                        </Tooltip>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>

            <BudgetItemDialog
                entry={entry}
                handle={editDialog}
                finalFocus={actionTrigger}
            />

            {canArchive && (
                <ArchiveBudgetItemDialog
                    entry={entry}
                    handle={archiveDialog}
                    finalFocus={actionTrigger}
                />
            )}
        </div>
    );
};
