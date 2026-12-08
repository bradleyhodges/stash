"use client";

import { Accessibility, type DragDropManagerInput } from "@dnd-kit/dom";
import { move } from "@dnd-kit/helpers";
import {
    DragDropProvider,
    type DragEndEvent,
    type DragStartEvent,
} from "@dnd-kit/react";
import { Button } from "@repo/design-system/components/button";
import { useReducedMotion } from "motion/react";
import type { JSX } from "react";
import { type ReactNode, useRef, useState } from "react";
import {
    type BudgetDraft,
    budgetDraftGroups,
    reorderBudgetDraft,
} from "@/lib/wealth/budget-editor";
import {
    type BudgetSort,
    budgetGroups,
    initialBudgetFilters,
} from "@/lib/wealth/budget-view";
import { ValidatedForm } from "../../forms/validated-form";
import { BudgetSavings } from "../allocation-list";
import { useBudgetEditor } from "../plan-provider";
import { BudgetSavingsHeading } from "../savings-heading";
import { BudgetCategoryGroup } from "./category-group";
import { BudgetCategoryIcon } from "./category-icon";
import { BudgetEditActionBar } from "./editor-actions";
import { BudgetLinkedItem } from "./linked-item";
import { BudgetProgressTiles } from "./progress-tiles";
import { BudgetTableHeader } from "./table-header";
import { BudgetItemsToolbar } from "./toolbar";

interface BudgetItemsProps {
    categoryIcons?: Record<string, { icon: ReactNode; color: string | null }>;
}

/** Keeps the edit actions and the form they submit in the same tab. */
export const BudgetItemsView = (props: BudgetItemsProps): JSX.Element => (
    <>
        <BudgetEditActionBar />

        <BudgetItems {...props} />
    </>
);

/**
 * Filters and orders the budget table while keeping a draft snapshot available for drag
 * cancellation.
 *
 * @param props - The category icons available to the budget groups.
 */
export const BudgetItems = ({
    categoryIcons = {},
}: BudgetItemsProps): JSX.Element | null => {
    const editor = useBudgetEditor();
    const plan = editor.tablePlan;
    const [filters, setFilters] = useState(initialBudgetFilters);
    const [sort, setSort] = useState<BudgetSort>(null);
    const snapshot = useRef<BudgetDraft | null>(null);
    const reduced = useReducedMotion();
    if (!plan) return null;

    // Hide the matching status column while editing so row controls have space
    const columns = editor.visibleColumns.filter(
        (column) => !editor.editing || column !== "status",
    );
    const groups = budgetGroups(
        plan,
        editor.draft?.categoryOrder ?? plan.editor?.categoryOrder ?? [],
        editor.draft?.itemOrder ?? plan.editor?.itemOrder ?? [],
        filters,
        sort,
        editor.editing,
        editor.retainedGroups,
    );
    const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
    const sortBy = (column: NonNullable<BudgetSort>["column"]) =>
        setSort((current) =>
            current?.column === column
                ? current.direction === "asc"
                    ? { column, direction: "desc" }
                    : null
                : { column, direction: "asc" },
        );

    // Send budget categories with no items to the end of the groups array, and then
    // order the remaining categories alphabetically.
    const orderedGroups = groups;
    // editor.editing
    //     ? groups
    //     : [...groups]
    //           .sort((a, b) => a.category.localeCompare(b.category))
    //           .sort((a, b) => {
    //               if (a.income !== b.income) return a.income ? -1 : 1;
    //               if (a.entries.length === 0 && b.entries.length > 0) return 1;
    //               if (a.entries.length > 0 && b.entries.length === 0) return -1;
    //               return 0;
    //           });

    return (
        <div className="min-w-0 space-y-10">
            <BudgetLinkedItem entries={plan.entries} />

            <BudgetProgressTiles
                plan={editor.preview ?? plan}
                reduced={reduced ?? false}
            />

            <section aria-label="Budget items" className="min-w-0 space-y-3">
                <BudgetItemsToolbar
                    editor={editor}
                    filters={filters}
                    plan={plan}
                    setFilters={setFilters}
                    reduced={reduced}
                />

                {editor.error && (
                    <p
                        role="alert"
                        className="rounded-md border border-red-600/20 bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300"
                    >
                        {editor.error}
                    </p>
                )}

                <DragDropProvider
                    plugins={plugins}
                    onDragStart={() => {
                        snapshot.current = editor.draft;
                    }}
                    onDragOver={(event) => {
                        if (
                            event.operation.source?.type !== "budget-item" &&
                            event.operation.source?.type !==
                                "budget-income-item"
                        )
                            return;
                        editor.setDraft((current) => {
                            if (!current) return current;
                            const grouped = budgetDraftGroups(current);
                            for (const group of groups)
                                grouped[group.id] ??= [];
                            const next = move(grouped, event);
                            if (
                                JSON.stringify(next) === JSON.stringify(grouped)
                            )
                                return current;

                            return reorderBudgetDraft(current, next);
                        });
                    }}
                    onDragEnd={(event) => {
                        if (event.canceled || !event.operation.target) {
                            editor.setDraft(snapshot.current);

                            return;
                        }
                        if (event.operation.source?.type === "budget-category")
                            editor.setDraft((current) => {
                                if (!current) return current;
                                const movable = groups.filter(
                                    (group) => !group.income,
                                );
                                const visible = new Set(
                                    movable.map((group) => group.category),
                                );
                                const reordered = move(
                                    movable.map((group) => group.id),
                                    event,
                                ).map((id) => id.slice(9));
                                let index = 0;

                                return {
                                    ...current,
                                    categoryOrder: [
                                        ...new Set([
                                            ...current.categoryOrder,
                                            ...visible,
                                        ]),
                                    ].map((category) =>
                                        visible.has(category)
                                            ? reordered[index++]
                                            : category,
                                    ),
                                };
                            });
                    }}
                >
                    <div
                        className="relative max-w-full overflow-x-auto overflow-y-hidden rounded-lg border border-kumo-line"
                        role="region"
                        aria-label="Budget table, scroll for more columns"
                    >
                        <ValidatedForm
                            id="budget-items-form"
                            onSubmit={() => editor.save()}
                        >
                            <fieldset
                                disabled={editor.saving}
                                className="min-w-0"
                            >
                                <table className="w-full table-auto border-collapse text-left">
                                    <caption className="sr-only">
                                        {editor.editing
                                            ? "Edit your budget. Drag handles also support Space and arrow keys."
                                            : `${count} budget items grouped by category.`}
                                    </caption>

                                    <BudgetTableHeader
                                        editor={editor}
                                        groups={groups}
                                        columns={columns}
                                        sort={sort}
                                        sortBy={sortBy}
                                    />

                                    {orderedGroups.map((group, index) => (
                                        <BudgetCategoryGroup
                                            key={group.id}
                                            {...group}
                                            icon={
                                                <BudgetCategoryIcon
                                                    {...group}
                                                    configured={
                                                        Object.hasOwn(
                                                            categoryIcons,
                                                            group.category,
                                                        )
                                                            ? categoryIcons[
                                                                  group.category
                                                              ]
                                                            : undefined
                                                    }
                                                    style={{
                                                        color:
                                                            categoryIcons[
                                                                group.category
                                                            ]?.color ??
                                                            "currentColor",
                                                    }}
                                                />
                                            }
                                            index={
                                                group.income
                                                    ? 0
                                                    : index -
                                                      (groups[0]?.income
                                                          ? 1
                                                          : 0)
                                            }
                                            columns={columns}
                                            plan={plan}
                                        />
                                    ))}
                                </table>
                            </fieldset>
                        </ValidatedForm>

                        {!groups.length && (
                            <div className="space-y-2 px-6 py-10 text-center">
                                <p className="font-medium">
                                    {editor.editing
                                        ? "Add your first budget item"
                                        : "No matching budget items"}
                                </p>

                                <p className="text-sm text-kumo-subtle">
                                    {editor.editing
                                        ? "Choose Add new item above to get started."
                                        : "Clear the filters, or enter edit mode to add your first item."}
                                </p>

                                {!editor.editing && (
                                    <Button
                                        variant="secondary"
                                        onClick={() =>
                                            setFilters(initialBudgetFilters)
                                        }
                                    >
                                        Clear filters
                                    </Button>
                                )}
                            </div>
                        )}
                    </div>
                </DragDropProvider>

                {editor.editing && (
                    <p className="text-xs text-kumo-subtle">
                        Amounts are averages. Weekly uses 52 payments per year.
                        On a drag handle, press Space, use the arrow keys, then
                        Space to drop.
                    </p>
                )}
            </section>

            <BudgetSavings plan={plan} heading={<BudgetSavingsHeading />} />
        </div>
    );
};

const plugins: DragDropManagerInput["plugins"] = (defaults) => [
    ...defaults,
    Accessibility.configure({
        announcements: {
            dragstart: ({ operation: { source } }: DragStartEvent) =>
                `Picked up ${source?.data.label ?? "budget item"}. Use arrow keys to move, Space to drop, or Escape to cancel.`,
            dragend: ({ canceled }: DragEndEvent) =>
                canceled
                    ? "Move cancelled."
                    : "Order updated in your budget draft.",
        },
    }),
];
