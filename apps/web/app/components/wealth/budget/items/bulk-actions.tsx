"use client";

import { Button } from "@repo/design-system/components/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import {
    BUDGET_PRIORITIES,
    type BudgetPriority,
} from "@repo/shared/budget/editor-types";
import type { JSX } from "react";
import { useBudgetEditor } from "../plan-provider";
import { BudgetPriorityIcon } from "./priority-icon";

/** Derives which bulk actions are available for the selected draft and linked rows. */
export const BudgetBulkActions = (): JSX.Element => {
    const editor = useBudgetEditor();
    const count = editor.selectedItems.length;
    const disabled = !count || editor.saving;
    const linked = editor.selectedItems.some((item) => !item.budget);

    return (
        <div className="mr-auto flex min-w-0 flex-wrap items-center gap-2">
            <p
                role="status"
                className="mr-2 basis-full text-sm text-kumo-subtle sm:basis-auto"
            >
                {count
                    ? `${count} selected`
                    : (editor.bulkMessage ??
                      (editor.dirty
                          ? "Unsaved changes"
                          : "Select items for bulk actions"))}
            </p>

            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button variant="secondary" disabled={disabled}>
                            Move to
                        </Button>
                    }
                />

                <DropdownMenuContent className="max-h-80 min-w-56">
                    {[...(editor.draft?.categoryOrder ?? [])]
                        .sort((a, b) => a.localeCompare(b))
                        .map((category) => (
                            <DropdownMenuItem
                                key={category}
                                disabled={editor.saving}
                                onClick={() =>
                                    editor.bulkAction({
                                        type: "category",
                                        category,
                                    })
                                }
                            >
                                {category}
                            </DropdownMenuItem>
                        ))}
                </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button variant="secondary" disabled={disabled}>
                            Priority
                        </Button>
                    }
                />

                <DropdownMenuContent className="min-w-40">
                    {(
                        Object.entries(BUDGET_PRIORITIES) as [
                            BudgetPriority,
                            string,
                        ][]
                    ).map(([priority, label]) => (
                        <DropdownMenuItem
                            key={priority}
                            disabled={editor.saving}
                            onClick={() =>
                                editor.bulkAction({
                                    type: "priority",
                                    priority,
                                })
                            }
                        >
                            <BudgetPriorityIcon priority={priority} />

                            {label}
                        </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>

            <Button
                variant="ghost"
                disabled={disabled || linked}
                className="text-red-700 dark:text-red-400"
                aria-describedby={
                    linked ? "budget-bulk-delete-help" : undefined
                }
                onClick={() => editor.bulkAction({ type: "delete" })}
            >
                Delete
            </Button>

            {count > 0 && (
                <Button
                    variant="ghost"
                    disabled={editor.saving}
                    onClick={() =>
                        editor.selectItems([...editor.selectedKeys], false)
                    }
                >
                    Clear selection
                </Button>
            )}

            {linked && (
                <p
                    id="budget-bulk-delete-help"
                    className="basis-full text-xs text-kumo-subtle"
                >
                    Linked income and loans can be moved or prioritised here.
                    Delete them on their source page.
                </p>
            )}
        </div>
    );
};
