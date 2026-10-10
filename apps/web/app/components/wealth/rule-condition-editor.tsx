"use client";

import { Accessibility, type DragDropManagerInput } from "@dnd-kit/dom";
import {
    DragDropProvider,
    type DragEndEvent,
    type DragOverEvent,
    type DragStartEvent,
} from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { MAX_RULE_CONDITIONS } from "@repo/database/transactions/rule-conditions";
import { Button } from "@repo/design-system/components/button";
import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
} from "@repo/design-system/components/input-group";
import { cn } from "@repo/design-system/lib/utils";
import { IconGripVertical, IconPlus, IconX } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import {
    conditionGroups,
    moveRuleCondition,
    type RuleConditionRow,
    removeRuleCondition,
} from "@/lib/transactions/rule-conditions";
import { SelectField } from "./form";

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
const conditionPlugins: DragDropManagerInput["plugins"] = (defaults) => [
    ...defaults,
    accessibility,
];

/** A flat sortable list with visible AND groups, matching the persisted OR-of-AND expression. */
export function RuleConditionEditor({
    rows,
    onChange,
    onDraggingChange,
}: {
    rows: RuleConditionRow[];
    onChange: (rows: RuleConditionRow[]) => void;
    onDraggingChange: (dragging: boolean) => void;
}) {
    const id = useId();
    const list = useRef<HTMLOListElement>(null);
    const [focusId, setFocusId] = useState<string | null>(null);
    useEffect(() => {
        if (!focusId) return;
        list.current
            ?.querySelector<HTMLInputElement>(
                `[data-condition-input="${focusId}"]`,
            )
            ?.focus();
        setFocusId(null);
    }, [focusId]);
    const groups = conditionGroups(rows);
    const update = (index: number, changes: Partial<RuleConditionRow>) => {
        onChange(
            rows.map((row, position) =>
                position === index ? { ...row, ...changes } : row,
            ),
        );
    };
    const add = (index: number) => {
        if (rows.length >= MAX_RULE_CONDITIONS) return;
        const row: RuleConditionRow = {
            id: crypto.randomUUID(),
            phrase: "",
            join: "AND",
        };
        const next = [...rows];
        next.splice(index + 1, 0, row);
        onChange(next);
        setFocusId(row.id);
    };
    const remove = (index: number) => {
        if (rows.length === 1) return;
        const next = removeRuleCondition(rows, index);
        onChange(next);
        setFocusId(next[Math.min(index, next.length - 1)].id);
    };
    return (
        <fieldset
            className="flex min-w-0 flex-col gap-2"
            aria-describedby={`${id}-help`}
        >
            <legend className="mb-2 w-full font-medium text-sm">
                <span className="flex items-center justify-between gap-2">
                    <span>Merchant or description contains</span>
                    <span className="font-normal text-kumo-subtle text-xs">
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
            <p id={`${id}-help`} className="text-kumo-subtle text-xs leading-5">
                Match every phrase in a group, or any alternative group.
                Capitalisation doesn’t matter.
                {rows.length > 1 &&
                    " Drag phrases to regroup them; AND/OR joins stay in place. On a handle, press Space, then use arrow keys to move and Space to drop."}
            </p>
            {rows.length > 1 && (
                <div className="rounded-lg border border-kumo-line bg-kumo-tint/30 px-3 py-2 text-xs leading-5">
                    <span className="font-medium">Matches: </span>
                    <output
                        aria-label="Rule expression"
                        className="break-words text-kumo-subtle"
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
}

function ConditionRow({
    row,
    index,
    startsGroup,
    endsGroup,
    count,
    helpId,
    onChange,
    onAdd,
    onRemove,
}: {
    row: RuleConditionRow;
    index: number;
    startsGroup: boolean;
    endsGroup: boolean;
    count: number;
    helpId: string;
    onChange: (changes: Partial<RuleConditionRow>) => void;
    onAdd: () => void;
    onRemove: () => void;
}) {
    const { ref, handleRef, isDragging } = useSortable({
        id: row.id,
        index,
        disabled: count === 1,
        data: { phrase: row.phrase },
    });
    return (
        <li
            ref={ref}
            data-condition-row={row.id}
            data-group-start={startsGroup || undefined}
            className={cn(
                "relative flex items-center gap-1 border-kumo-line border-x bg-kumo-tint/30 px-1 py-1.5 sm:gap-2 sm:px-2",
                startsGroup && "rounded-t-lg border-t pt-2",
                endsGroup && "rounded-b-lg border-b pb-2",
                startsGroup && index > 0 && "mt-3",
                isDragging && "z-10 rounded-lg shadow-md",
            )}
        >
            <Button
                ref={handleRef}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Move condition ${index + 1}`}
                disabled={count === 1}
                className="shrink-0 cursor-grab touch-none text-kumo-subtle active:cursor-grabbing"
            >
                <IconGripVertical aria-hidden="true" />
            </Button>
            <div className="w-18 shrink-0">
                {index === 0 ? (
                    <span className="block px-2 font-semibold text-kumo-subtle text-xs">
                        WHEN
                    </span>
                ) : (
                    <SelectField
                        label={`Join for condition ${index + 1}`}
                        showLabel={false}
                        value={row.join}
                        onValueChange={(join) =>
                            onChange({ join: join === "OR" ? "OR" : "AND" })
                        }
                        className="h-10! min-h-10! px-2! font-semibold text-xs!"
                    >
                        <option value="AND">AND</option>
                        <option value="OR">OR</option>
                    </SelectField>
                )}
            </div>
            <InputGroup className="h-11 min-w-0 flex-1 bg-background">
                <InputGroupInput
                    data-condition-input={row.id}
                    aria-label={`Condition ${index + 1}`}
                    aria-describedby={helpId}
                    name={index === 0 ? "pattern" : `condition-${index + 1}`}
                    value={row.phrase}
                    onChange={(event) =>
                        onChange({ phrase: event.target.value })
                    }
                    minLength={2}
                    maxLength={160}
                    required
                    placeholder="e.g. electricity provider"
                    className="h-full text-base"
                />
                <InputGroupAddon align="inline-end" className="gap-0">
                    <InputGroupButton
                        size="icon-sm"
                        aria-label={`Add condition after ${index + 1}`}
                        title="Add condition"
                        disabled={count >= MAX_RULE_CONDITIONS}
                        onClick={onAdd}
                    >
                        <IconPlus aria-hidden="true" />
                    </InputGroupButton>
                    {count > 1 && (
                        <InputGroupButton
                            size="icon-sm"
                            aria-label={`Remove condition ${index + 1}`}
                            title="Remove condition"
                            onClick={onRemove}
                        >
                            <IconX aria-hidden="true" />
                        </InputGroupButton>
                    )}
                </InputGroupAddon>
            </InputGroup>
        </li>
    );
}
