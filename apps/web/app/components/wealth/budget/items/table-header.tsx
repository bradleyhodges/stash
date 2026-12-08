import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowDown,
    IconArrowsSort,
    IconArrowUp,
} from "@tabler/icons-react";
import type { JSX } from "react";
import type { BudgetSort, budgetGroups } from "@/lib/wealth/budget-view";
import type { useBudgetEditor } from "../plan-provider";
import { COLUMN_LABELS } from "./column-labels";
import { BudgetSelectionCheckbox } from "./selection-checkbox";

/**
 * Shows the current sort order and replaces sorting with selection controls during editing.
 *
 * @param props - The visible table columns and groups, with their sort and edit state.
 */
export const BudgetTableHeader = ({
    editor,
    groups,
    columns,
    sort,
    sortBy,
}: {
    editor: ReturnType<typeof useBudgetEditor>;
    groups: ReturnType<typeof budgetGroups>;
    columns: ReturnType<typeof useBudgetEditor>["visibleColumns"];
    sort: BudgetSort;
    sortBy: (column: NonNullable<BudgetSort>["column"]) => void;
}): JSX.Element => (
    <thead className="items-center gap-2 bg-kumo-tint/50 px-3 py-2.5 text-base font-semibold text-kumo-subtle">
        <tr className="border-b border-kumo-line">
            {editor.editing && (
                <th scope="col" className="w-4 min-w-4 py-1 pl-3">
                    <BudgetSelectionCheckbox
                        keys={groups.flatMap((group) =>
                            group.entries.map((entry) => entry.id),
                        )}
                        label="Select all budget items"
                    />
                </th>
            )}

            {[
                {
                    key: "name" as const,
                    label: "Item",
                },
                ...columns.map((key) => ({
                    key,
                    label: COLUMN_LABELS[key],
                })),
            ].map(({ key, label }) => (
                <th
                    key={key}
                    scope="col"
                    aria-sort={
                        sort?.column === key && !editor.editing
                            ? sort.direction === "asc"
                                ? "ascending"
                                : "descending"
                            : "none"
                    }
                    className={cn(
                        "px-3 py-1 font-medium",
                        key === "merchant" && "min-w-32",
                        [
                            "amount",
                            "percent",
                            "monthly",
                            "weekly",
                            "yearly",
                        ].includes(key) && "min-w-28",
                    )}
                >
                    <button
                        type="button"
                        disabled={editor.editing}
                        onClick={() => sortBy(key)}
                        className={cn(
                            "group flex min-h-10 items-center gap-1 whitespace-nowrap transition-colors hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-primary dark:hover:text-gray-200",
                            [
                                "amount",
                                "percent",
                                "monthly",
                                "weekly",
                                "yearly",
                            ].includes(key) && "ml-auto",
                        )}
                    >
                        {label}

                        {sort?.column === key &&
                            !editor.editing &&
                            (sort.direction === "asc" ? (
                                <IconArrowUp
                                    className="-my-0.5 size-3.5 text-primary"
                                    stroke={2.5}
                                />
                            ) : (
                                <IconArrowDown
                                    className="-my-0.5 size-3.5 text-primary"
                                    stroke={2.5}
                                />
                            ))}

                        {sort?.column !== key && !editor.editing && (
                            <IconArrowsSort
                                stroke={2}
                                className="-my-0.5 size-3.5 opacity-0 transition-opacity group-hover:opacity-50"
                                data-slot="hover-indicator"
                            />
                        )}
                    </button>
                </th>
            ))}

            <th scope="col">
                <span className="sr-only">Edit item</span>
            </th>
        </tr>
    </thead>
);
