"use client";

import { useSortable } from "@dnd-kit/react/sortable";
import { Button } from "@repo/design-system/components/button";
import { cn } from "@repo/design-system/lib/utils";
import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/shared/budget/allocation-types";
import type { BudgetColumn } from "@repo/shared/budget/editor-types";
import {
    IconChevronDown,
    IconGripVertical,
    IconPlus,
} from "@tabler/icons-react";
import { useReducedMotion } from "motion/react";
import type { JSX } from "react";
import { type ReactNode, useState } from "react";
import { money } from "@/lib/wealth/format";
import { useBudgetEditor } from "../plan-provider";
import { BudgetGridRow } from "./grid-row";
import { BudgetItemDialog } from "./item-dialog";
import { PERIOD_FACTOR } from "./period-factor";
import { BudgetSelectionCheckbox } from "./selection-checkbox";

/**
 * Groups budget entries by direction and category and keeps reorder targets available during
 * editing.
 *
 * @param props - The group's identity, entries and column configuration.
 */
export const BudgetCategoryGroup = ({
    id,
    income,
    category,
    icon,
    entries,
    index,
    columns,
    plan,
}: {
    id: string;
    income: boolean;
    category: string;
    icon?: ReactNode;
    entries: RoutedEntry[];
    index: number;
    columns: BudgetColumn[];
    plan: AllocationPlan;
}): JSX.Element => {
    const editor = useBudgetEditor();
    const reduced = useReducedMotion();
    const [collapsed, setCollapsed] = useState(false);
    const editingDisabled = !editor.editing || editor.saving;

    // Restrict drag targets to entries with the same income or expense direction
    const dragKind = income
        ? {
              group: "budget-income",
              type: "budget-income",
              accept: ["budget-income-item"],
          }
        : {
              group: "budget-categories",
              type: "budget-category",
              accept: ["budget-category", "budget-item"],
          };
    const { ref, handleRef, isDragging, isDropTarget } = useSortable({
        id,
        index,
        ...dragKind,
        collisionPriority: -1,
        disabled: {
            draggable: income || editingDisabled,
            droppable: editingDisabled,
        },
        transition: reduced ? null : { duration: 180 },
        data: { label: category },
    });
    const currencies = [...new Set(entries.map((entry) => entry.currency))];
    const monthly = entries.reduce(
        (sum, entry) => sum + (entry.monthlyAmount ?? 0),
        0,
    );

    // Keep the rows available for selection and reorder while editing
    const expanded = editor.editing || !collapsed;

    return (
        <tbody
            ref={ref}
            data-budget-category={category}
            className={cn(
                "transition-colors duration-150 motion-reduce:transition-none [&_tr]:first:border-t-0",
                !entries.length && !isDropTarget
                    ? "text-kumo-subtle"
                    : "text-foreground",
                isDragging && "relative z-20 shadow-md",
            )}
        >
            <tr
                className={cn(
                    "peer/row w-full border-y border-kumo-line bg-kumo-tint",
                    isDropTarget &&
                        editor.editing &&
                        "bg-blue-50 dark:bg-blue-950/40",
                )}
            >
                {editor.editing && (
                    <td className="w-4 min-w-4 py-1 pl-3">
                        <BudgetSelectionCheckbox
                            keys={entries.map((entry) => entry.id)}
                            label={`Select all items in ${category}`}
                        />
                    </td>
                )}

                <th
                    scope="rowgroup"
                    className="w-full px-3 text-left font-semibold"
                >
                    <div className="flex items-center gap-1">
                        <BudgetCategoryLabel
                            category={category}
                            income={income}
                            icon={icon}
                            editor={editor}
                            expanded={expanded}
                            onToggle={() => setCollapsed(!collapsed)}
                            handleRef={handleRef}
                        />
                    </div>
                </th>

                {columns.map((column, index) => (
                    <td
                        key={column}
                        className={cn(
                            "items-center gap-2 px-3 text-sm font-semibold text-kumo-subtle/70 tabular-nums transition-none",
                            isDropTarget && editor.editing && "opacity-0",
                            index === 0
                                ? "text-left font-normal"
                                : "text-right font-semibold",
                        )}
                    >
                        {index === 0 && <span>{entries.length} items</span>}

                        {plan.editor?.showCategoryTotals &&
                            (column === "monthly" ||
                                column === "weekly" ||
                                column === "yearly") &&
                            (currencies.length > 1 ? (
                                <span className="text-xs font-normal text-kumo-subtle">
                                    Mixed currencies
                                </span>
                            ) : (
                                money(
                                    (monthly * 12) / PERIOD_FACTOR[column],
                                    currencies[0] ?? plan.currency,
                                    !(plan.editor?.showCents ?? true),
                                )
                            ))}
                    </td>
                ))}

                <td />
            </tr>

            {expanded && (
                <>
                    {entries.map((entry, index) => (
                        <BudgetGridRow
                            key={entry.id}
                            entry={entry}
                            index={index}
                            columns={columns}
                            plan={plan}
                        />
                    ))}

                    {editor.editing && !isDragging && (
                        <CategoryAddItemRow
                            category={category}
                            income={income}
                            columns={columns}
                            editor={editor}
                            isDropTarget={isDropTarget}
                            entries={entries}
                        />
                    )}
                </>
            )}
        </tbody>
    );
};

const BudgetCategoryLabel = ({
    category,
    income,
    icon,
    editor,
    expanded,
    onToggle,
    handleRef,
}: {
    category: string;
    income: boolean;
    icon?: ReactNode;
    editor: ReturnType<typeof useBudgetEditor>;
    expanded: boolean;
    onToggle: () => void;
    handleRef: ReturnType<typeof useSortable>["handleRef"];
}) => (
    <>
        {" "}
        {/* A mounted handle keeps dnd-kit accessibility attributes off the row group. */}
        <Button
            ref={handleRef}
            variant="ghost"
            shape="square"
            hidden={income || !editor.editing}
            disabled={income || !editor.editing || editor.saving}
            aria-label={`Move ${category} category`}
            className={cn(
                "min-h-10 min-w-10 cursor-grab touch-none active:cursor-grabbing",
                (income || !editor.editing) && "hidden",
            )}
            icon={<IconGripVertical className="size-4" />}
        />
        <button
            type="button"
            className="flex min-h-11 items-center gap-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default"
            disabled={editor.editing}
            aria-expanded={expanded}
            onClick={onToggle}
        >
            {!editor.editing && (
                <IconChevronDown
                    aria-hidden="true"
                    className={cn(
                        "size-4 transition-transform motion-reduce:transition-none",
                        !expanded && "-rotate-90",
                    )}
                />
            )}

            {icon}

            {category}
        </button>
    </>
);

const CategoryAddItemRow = ({
    category,
    income,
    columns,
    editor,
    isDropTarget,
    entries,
}: {
    category: string;
    income: boolean;
    columns: BudgetColumn[];
    editor: ReturnType<typeof useBudgetEditor>;
    isDropTarget: boolean;
    entries: RoutedEntry[];
}) => (
    <tr className="mb-4 h-0 peer-hover/row:**:data-[slot='add-item']:h-13 peer-hover/row:**:data-[slot='add-item']:px-3 peer-hover/row:**:data-[slot='add-item']:py-2 hover:**:data-[slot='add-item']:h-13 hover:**:data-[slot='add-item']:px-3 hover:**:data-[slot='add-item']:py-2">
        <td
            colSpan={columns.length + (editor.editing ? 3 : 2)}
            className={editor.editing ? "w-32!" : undefined}
        >
            <div
                className={cn(
                    "h-0 overflow-hidden transition-all will-change-auto",
                    entries.length > 0
                        ? "ml-8 w-[calc(100%-32px)]"
                        : "ml-16 w-[calc(100%-64px)]",
                )}
                data-slot="add-item"
            >
                <BudgetItemDialog
                    category={income ? undefined : category}
                    direction={income ? "income" : "expense"}
                    trigger={
                        <Button
                            variant="ghost"
                            disabled={editor.saving}
                            className={cn(
                                "min-h-10 w-full justify-start border border-dashed border-kumo-line px-3 text-sm text-kumo-subtle hover:border-primary/50 hover:text-primary",
                                isDropTarget &&
                                    "border-primary/50 text-primary",
                            )}
                            icon={<IconPlus className="size-4" />}
                        >
                            Add item
                            <span className="sr-only"> to {category}</span>
                        </Button>
                    }
                />
            </div>
        </td>
    </tr>
);
