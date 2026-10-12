"use client";

import {
    BUDGET_COLUMNS,
    type BudgetColumn,
} from "@repo/database/budget/editor-types";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    IconAdjustmentsHorizontal,
    IconCheck,
    IconPencil,
} from "@tabler/icons-react";
import { useBudgetEditor, useBudgetPagePlan } from "./plan-provider";

export const columnLabels: Record<BudgetColumn, string> = {
    amount: "Amount",
    percent: "Percent",
    merchant: "Payee / merchant",
    cadence: "Cadence",
    monthly: "Monthly",
    weekly: "Weekly",
    yearly: "Yearly",
    account: "Account",
    priority: "Priority",
    status: "Status",
};

export function BudgetEditToggle() {
    const editor = useBudgetEditor();
    const { data } = useBudgetPagePlan();
    return (
        <Button
            variant={editor.editing ? "primary" : "secondary"}
            disabled={!data || editor.saving || editor.savingColumns}
            aria-pressed={editor.editing}
            onClick={() =>
                editor.editing ? editor.finishEdit() : editor.beginEdit()
            }
            icon={<IconPencil className="size-4" />}
        >
            Edit mode
        </Button>
    );
}

export function BudgetEditActions() {
    const editor = useBudgetEditor();
    return (
        <div className="flex shrink-0 items-center gap-2">
            <DropdownMenu>
                <DropdownMenuTrigger
                    render={
                        <Button
                            variant="secondary"
                            aria-label="Choose budget columns"
                            icon={
                                <IconAdjustmentsHorizontal className="size-4" />
                            }
                        >
                            Columns
                        </Button>
                    }
                />
                <DropdownMenuContent align="end" className="w-52">
                    {BUDGET_COLUMNS.map((column) => (
                        <DropdownMenuCheckboxItem
                            key={column}
                            checked={editor.visibleColumns.includes(column)}
                            disabled={editor.saving || editor.savingColumns}
                            closeOnClick={false}
                            className="min-h-10"
                            onCheckedChange={(checked) => {
                                const next = BUDGET_COLUMNS.filter((key) =>
                                    key === column
                                        ? checked
                                        : editor.visibleColumns.includes(key),
                                );
                                void editor.saveColumns(next);
                            }}
                        >
                            {columnLabels[column]}
                            {column === "status" && editor.editing
                                ? " (view mode)"
                                : ""}
                        </DropdownMenuCheckboxItem>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
            {editor.editing ? (
                <>
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={editor.saving}
                        onClick={editor.cancelEdit}
                    >
                        Cancel
                    </Button>
                    <Button
                        key="save-budget"
                        type="submit"
                        form="budget-items-form"
                        variant="primary"
                        className="min-w-24 bg-blue-600 text-white hover:bg-blue-700"
                        loading={editor.saving}
                        icon={<IconCheck className="size-4" />}
                    >
                        {editor.saving ? "Saving…" : "Save"}
                    </Button>
                </>
            ) : (
                <Button
                    key="edit-budget"
                    variant="primary"
                    disabled={editor.savingColumns}
                    onClick={editor.beginEdit}
                    icon={<IconPencil className="size-4" />}
                >
                    Edit budget
                </Button>
            )}
        </div>
    );
}
