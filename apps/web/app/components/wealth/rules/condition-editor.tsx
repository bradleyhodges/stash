"use client";

import { Accessibility, type DragDropManagerInput } from "@dnd-kit/dom";
import {
    DragDropProvider,
    type DragEndEvent,
    type DragOverEvent,
    type DragStartEvent,
} from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import { MAX_RULE_CONDITIONS } from "@repo/database/transactions/rule-conditions";
import type { JSX } from "react";
import { useEffect, useId, useRef } from "react";
import { randomUUID } from "@/lib/random-uuid";
import {
    conditionGroups,
    moveRuleCondition,
    type RuleConditionRow,
    removeRuleCondition,
} from "@/lib/transactions/rule-conditions";
import { ConditionRow } from "./condition-row";

const accessibility = Accessibility.configure({
    announcements: {
        dragstart({ operation: { source } }: DragStartEvent) {
            if (isSortable(source))
                return `Picked up condition ${source.initialIndex + 1}: ${source.data.phrase || "empty phrase"}.`;
        },
        dragover({ operation: { source } }: DragOverEvent) {
            if (isSortable(source))
                return `Condition moving to position ${source.index + 1}.`;
        },
        dragend({ operation: { source }, canceled }: DragEndEvent) {
            if (canceled) return "Move cancelled. Conditions are unchanged.";
            if (isSortable(source))
                return `Condition dropped at position ${source.index + 1}.`;
        },
    },
});

/** A flat sortable list with visible AND groups, matching the persisted OR-of-AND expression. */
export const RuleConditionEditor = ({
    rows,
    onChange,
    onDraggingChange,
}: {
    rows: RuleConditionRow[];
    onChange: (rows: RuleConditionRow[]) => void;
    onDraggingChange: (dragging: boolean) => void;
}): JSX.Element => {
    const id = useId();
    const list = useRef<HTMLOListElement>(null);
    const focusId = useRef<string | null>(null);
    useEffect(() => {
        if (!focusId.current) return;
        list.current
            ?.querySelector<HTMLInputElement>(
                `[data-condition-input="${focusId.current}"]`,
            )
            ?.focus();
        focusId.current = null;
    }, [rows]);
    const groups = conditionGroups(rows);
    const update = (index: number, changes: Partial<RuleConditionRow>) => {
        onChange(
            rows.map((row, position) =>
                position === index ? { ...row, ...changes } : row,
            ),
        );
    };

    /**
     * Inserts a condition after the selected row and moves focus to the new field.
     *
     * @param index - The zero-based position of the preceding condition.
     */
    const add = (index: number): void => {
        if (rows.length >= MAX_RULE_CONDITIONS) return;
        const row: RuleConditionRow = {
            id: randomUUID(),
            phrase: "",
            join: "AND",
        };
        const next = [...rows];
        next.splice(index + 1, 0, row);
        focusId.current = row.id;
        onChange(next);
    };

    /**
     * Removes a condition while keeping at least one row and identifying a nearby focus
     * target.
     *
     * @param index - The zero-based position of the condition to remove.
     */
    const remove = (index: number): void => {
        if (rows.length === 1) return;
        const next = removeRuleCondition(rows, index);
        focusId.current = next[Math.min(index, next.length - 1)].id;
        onChange(next);
    };

    return (
        <fieldset
            className="flex min-w-0 flex-col gap-2"
            aria-describedby={`${id}-help`}
        >
            <legend className="mb-2 w-full text-sm font-medium">
                <span className="flex items-center justify-between gap-2">
                    <span>Merchant or description contains</span>

                    <span className="text-xs font-normal text-kumo-subtle">
                        {rows.length} / {MAX_RULE_CONDITIONS}
                    </span>
                </span>
            </legend>

            <DragDropProvider
                plugins={conditionPlugins}
                onDragStart={() => onDraggingChange(true)}
                onDragEnd={(event) => {
                    onDraggingChange(false);
                    if (event.canceled) return;
                    const { source } = event.operation;
                    if (isSortable(source))
                        onChange(
                            moveRuleCondition(
                                rows,
                                source.initialIndex,
                                source.index,
                            ),
                        );
                }}
            >
                <ol
                    ref={list}
                    aria-label="Matching conditions"
                    className="min-w-0"
                >
                    {rows.map((row, index) => (
                        <ConditionRow
                            key={row.id}
                            row={row}
                            index={index}
                            startsGroup={index === 0 || row.join === "OR"}
                            endsGroup={
                                index === rows.length - 1 ||
                                rows[index + 1].join === "OR"
                            }
                            count={rows.length}
                            helpId={`${id}-help`}
                            onChange={(changes) => update(index, changes)}
                            onAdd={() => add(index)}
                            onRemove={() => remove(index)}
                        />
                    ))}
                </ol>
            </DragDropProvider>

            <p id={`${id}-help`} className="text-xs leading-5 text-kumo-subtle">
                Match every phrase in a group, or any alternative group.
                Capitalisation doesn't matter.
                {rows.length > 1 &&
                    " Drag phrases to regroup them; AND/OR joins stay in place. On a handle, press Space, then use arrow keys to move and Space to drop."}
            </p>

            {rows.length > 1 && (
                <div className="rounded-lg border border-kumo-line bg-kumo-tint/30 px-3 py-2 text-xs leading-5">
                    <span className="font-medium">Matches: </span>

                    <output
                        aria-label="Rule expression"
                        className="wrap-break-word text-kumo-subtle"
                    >
                        {groups
                            .map((group) => {
                                const phrases = group
                                    .map((phrase) =>
                                        JSON.stringify(phrase || "…"),
                                    )
                                    .join(" AND ");

                                return group.length > 1
                                    ? `(${phrases})`
                                    : phrases;
                            })
                            .join(" OR ")}
                    </output>
                </div>
            )}
        </fieldset>
    );
};

const conditionPlugins: DragDropManagerInput["plugins"] = (defaults) => [
    ...defaults,
    accessibility,
];
