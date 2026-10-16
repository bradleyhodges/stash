/** biome-ignore-all lint/a11y/noNoninteractiveTabindex: The overflowing table needs a keyboard focus stop for horizontal scrolling. */
"use client";

import { Accessibility, type DragDropManagerInput } from "@dnd-kit/dom";
import { move } from "@dnd-kit/helpers";
import {
    DragDropProvider,
    type DragEndEvent,
    type DragStartEvent,
} from "@dnd-kit/react";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowDown,
    IconArrowsSort,
    IconArrowUp,
} from "@tabler/icons-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useRef, useState } from "react";
import {
    HelpCallout,
    HelpCalloutClose,
    HelpCalloutContent,
    HelpCalloutDescription,
    HelpCalloutHeader,
    HelpCalloutTitle,
    HelpCalloutTrigger,
} from "@/app/components/wealth/shared/help-callout";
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
import { SectionDescription, SectionTitle } from "../shared/section";
import { BudgetSavings } from "./allocation-list";
import { BudgetBulkActions } from "./bulk-actions";
import { BudgetCategoryGroup } from "./category-group";
import { BudgetCategoryIcon } from "./category-icon";
import { BudgetEditActions, columnLabels } from "./editor-actions";
import { BudgetFilters } from "./item-filters";
import { BudgetLinkedItem } from "./linked-item";
import { useBudgetEditor } from "./plan-provider";
import { BudgetProgressTiles } from "./progress-tiles";
import { BudgetSelectionCheckbox } from "./selection-checkbox";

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

export function BudgetItems({
    categoryIcons = {},
}: {
    categoryIcons?: Record<string, { icon: ReactNode; color: string | null }>;
}) {
    const editor = useBudgetEditor();
    const plan = editor.tablePlan;
    const [filters, setFilters] = useState(initialBudgetFilters);
    const [sort, setSort] = useState<BudgetSort>(null);
    const snapshot = useRef<BudgetDraft | null>(null);
    const reduced = useReducedMotion();
    if (!plan) return null;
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
                <motion.div
                    className={cn(
                        "relative flex flex-row flex-nowrap items-center gap-3",
                        !editor.editing ? "justify-between" : "justify-end",
                    )}
                >
                    <AnimatePresence initial={false} mode="popLayout">
                        {!editor.editing && (
                            <motion.div
                                key="filters"
                                initial={{ opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                layout
                                transition={{
                                    duration: reduced ? 0 : 0.18,
                                }}
                                className="min-w-0 flex-1 basis-full 2xl:basis-auto"
                            >
                                <BudgetFilters
                                    filters={filters}
                                    plan={plan}
                                    onChange={(field, value) =>
                                        setFilters((current) => ({
                                            ...current,
                                            [field]: value,
                                        }))
                                    }
                                    onReset={() =>
                                        setFilters(initialBudgetFilters)
                                    }
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {editor.editing && <BudgetBulkActions />}
                    <BudgetEditActions />
                </motion.div>

                {editor.error && (
                    <p
                        role="alert"
                        className="rounded-md border border-red-600/20 bg-red-50 px-3 py-2 text-red-700 text-sm dark:bg-red-950/30 dark:text-red-300"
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
                        tabIndex={0}
                        role="region"
                        aria-label="Budget table, scroll for more columns"
                    >
                        <form
                            id="budget-items-form"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void editor.save();
                            }}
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

                                    <thead className="items-center gap-2 bg-kumo-tint/50 px-3 py-2.5 font-semibold text-base text-kumo-subtle">
                                        <tr className="border-kumo-line border-b">
                                            {editor.editing && (
                                                <th
                                                    scope="col"
                                                    className="w-4 min-w-4 py-1 pl-3"
                                                >
                                                    <BudgetSelectionCheckbox
                                                        keys={groups.flatMap(
                                                            (group) =>
                                                                group.entries.map(
                                                                    (entry) =>
                                                                        entry.id,
                                                                ),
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
                                                    label: columnLabels[key],
                                                })),
                                            ].map(({ key, label }) => (
                                                <th
                                                    key={key}
                                                    scope="col"
                                                    aria-sort={
                                                        sort?.column === key &&
                                                        !editor.editing
                                                            ? sort.direction ===
                                                              "asc"
                                                                ? "ascending"
                                                                : "descending"
                                                            : "none"
                                                    }
                                                    className={cn(
                                                        "px-3 py-1 font-medium",
                                                        key === "merchant" &&
                                                            "min-w-32",
                                                        [
                                                            "amount",
                                                            "percent",
                                                            "monthly",
                                                            "weekly",
                                                            "yearly",
                                                        ].includes(key) &&
                                                            "min-w-28",
                                                    )}
                                                >
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            editor.editing
                                                        }
                                                        onClick={() =>
                                                            sortBy(key)
                                                        }
                                                        className={cn(
                                                            "group flex min-h-10 items-center gap-1 whitespace-nowrap transition-colors hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-primary dark:hover:text-gray-200",
                                                            [
                                                                "amount",
                                                                "percent",
                                                                "monthly",
                                                                "weekly",
                                                                "yearly",
                                                            ].includes(key) &&
                                                                "ml-auto",
                                                        )}
                                                    >
                                                        {label}
                                                        {sort?.column === key &&
                                                            !editor.editing &&
                                                            (sort.direction ===
                                                            "asc" ? (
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
                                                        {sort?.column !== key &&
                                                            !editor.editing && (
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
                                                <span className="sr-only">
                                                    Edit item
                                                </span>
                                            </th>
                                        </tr>
                                    </thead>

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
                                                    style={
                                                        {
                                                            color:
                                                                categoryIcons[
                                                                    group
                                                                        .category
                                                                ]?.color ??
                                                                "currentColor",
                                                        } as React.CSSProperties
                                                    }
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
                        </form>

                        {!groups.length && (
                            <div className="space-y-2 px-6 py-10 text-center">
                                <p className="font-medium">
                                    {editor.editing
                                        ? "Add your first budget item"
                                        : "No matching budget items"}
                                </p>
                                <p className="text-kumo-subtle text-sm">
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
                    <p className="text-kumo-subtle text-xs">
                        Amounts are averages. Weekly uses 52 payments per year.
                        On a drag handle, press Space, use the arrow keys, then
                        Space to drop.
                    </p>
                )}
            </section>

            <BudgetSavings
                plan={plan}
                heading={
                    <div key="savings-heading">
                        <div className="flex items-center gap-1.5">
                            <SectionTitle>Give your savings a job</SectionTitle>
                            <HelpCallout>
                                <HelpCalloutTrigger aria-label="About Give your savings a job" />
                                <HelpCalloutContent>
                                    <HelpCalloutHeader>
                                        <HelpCalloutTitle>
                                            Give your savings a job
                                        </HelpCalloutTitle>
                                        <HelpCalloutClose />
                                    </HelpCalloutHeader>
                                    <HelpCalloutDescription>
                                        Savings allocations reduce left to
                                        allocate, but are not spending. They
                                        appear in your payday transfer plan.
                                        Multiple goals can use one account
                                        without each claiming its entire
                                        balance.
                                    </HelpCalloutDescription>
                                </HelpCalloutContent>
                            </HelpCallout>
                        </div>
                        <SectionDescription>
                            Reserve money for the things you’re working towards.
                        </SectionDescription>
                    </div>
                }
            />
        </div>
    );
}
