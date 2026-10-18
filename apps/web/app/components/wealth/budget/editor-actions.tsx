"use client";

import * as m from "framer-motion/m";

import { BUDGET_COLUMNS } from "@repo/database/budget/editor-types";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuTrigger,
} from "@repo/design-system/components/dropdown-menu";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconAdjustmentsHorizontal,
    IconCheck,
    IconPencil,
    IconPlus,
} from "@tabler/icons-react";
import { AnimatePresence, domMax, LazyMotion } from "framer-motion";
import { useMemo } from "react";
import { changedBudgetItems } from "@/lib/wealth/budget-editor";
import { BudgetItemDialog } from "./item-dialog";
import { useBudgetEditor, useBudgetPagePlan } from "./plan-provider";

export { columnLabels } from "./column-labels";

import { columnLabels } from "./column-labels";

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
    const count = editor.selectedItems.length;
    const disabled = !count || editor.saving;

    return (
        <div className="flex flex-wrap items-center justify-end gap-2 xl:flex-nowrap">
            {!editor.editing && (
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
                                onCheckedChange={(checked) => {
                                    const next = BUDGET_COLUMNS.filter((key) =>
                                        key === column
                                            ? checked
                                            : editor.visibleColumns.includes(
                                                  key,
                                              ),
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
            )}

            {editor.editing ? (
                <div className="flex items-center gap-4">
                    <BudgetItemDialog
                        trigger={
                            <Button
                                type="button"
                                variant="tertiary"
                                disabled={editor.saving}
                                icon={<IconPlus className="size-4" />}
                            >
                                Add new item
                            </Button>
                        }
                    />
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            disabled={editor.saving}
                            onClick={editor.cancelEdit}
                        >
                            {editor.dirty ? "Discard changes" : "Cancel"}
                        </Button>

                        <Button
                            key="save-budget"
                            type="submit"
                            form="budget-items-form"
                            variant="primary"
                            className="min-w-24 items-center justify-center bg-blue-600 text-center text-white hover:bg-blue-700"
                            loading={editor.saving}
                            disabled={disabled}
                            icon={<IconCheck className="size-4" />}
                        >
                            {editor.saving ? "Saving…" : "Save"}
                        </Button>
                    </div>
                </div>
            ) : (
                <Button
                    key="edit-budget"
                    variant="tertiary"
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

export const BudgetEditActionBar = () => {
    const editor = useBudgetEditor();
    const count = useMemo(
        () => (editor.draft ? changedBudgetItems(editor.draft).length : 0),
        [editor.draft],
    );
    const disabled = !count || editor.saving;

    return (
        <LazyMotion features={domMax}>
            <AnimatePresence>
                {editor.editing && (
                    <m.div
                        layout
                        className="pointer-events-none fixed right-0 bottom-0 left-0 z-40 flex h-30 w-full max-w-100vw items-center justify-center"
                        style={{
                            paddingLeft: "var(--sidebar-width)",
                        }}
                    >
                        <m.div
                            className="pointer-events-auto m-0 flex h-14 w-full max-w-2xl flex-row items-center justify-between gap-6 rounded-xl bg-gray-900/90 p-3 text-white shadow-2xl backdrop-blur-sm dark:bg-white/90 dark:text-[#09090b]"
                            initial={{
                                opacity: 0,
                                scale: 0.95,
                                y: 30,
                                filter: "blur(5px)",
                            }}
                            animate={{
                                opacity: 1,
                                scale: 1,
                                y: 0,
                                filter: "blur(0px)",
                            }}
                            exit={{
                                opacity: 0,
                                scale: 0.95,
                                y: 30,
                                filter: "blur(5px)",
                            }}
                            transition={{ duration: 0.2, ease: "easeInOut" }}
                        >
                            <div>
                                <BudgetItemDialog
                                    trigger={
                                        <Button
                                            type="button"
                                            variant="tertiary"
                                            disabled={editor.saving}
                                            icon={
                                                <IconPlus className="size-4" />
                                            }
                                            className="ring-0!"
                                        >
                                            Add new item
                                        </Button>
                                    }
                                />
                            </div>

                            <div className="flex flex-1 flex-row items-center justify-end gap-2">
                                <p
                                    role="status"
                                    className={cn(
                                        "mr-2 basis-full text-kumo-subtle text-sm sm:basis-auto",
                                        count === 0 && "hidden",
                                    )}
                                >
                                    {`${count} unsaved changes`}
                                </p>

                                <div className="flex flex-row items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={editor.saving}
                                        onClick={editor.cancelEdit}
                                    >
                                        {editor.dirty
                                            ? "Discard changes"
                                            : "Cancel"}
                                    </Button>

                                    <Button
                                        key="save-budget"
                                        type="submit"
                                        form="budget-items-form"
                                        variant="primary"
                                        className="min-w-24 items-center justify-center bg-blue-600 text-center text-white hover:bg-blue-700"
                                        loading={editor.saving}
                                        disabled={disabled}
                                        icon={<IconCheck className="size-4" />}
                                    >
                                        {editor.saving ? "Saving…" : "Save"}
                                    </Button>
                                </div>
                            </div>
                        </m.div>
                    </m.div>
                )}
            </AnimatePresence>
        </LazyMotion>
    );
};
