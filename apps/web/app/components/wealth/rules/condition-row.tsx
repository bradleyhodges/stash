"use client";

import { useSortable } from "@dnd-kit/react/sortable";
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
import type { ReactElement } from "react";
import type { RuleConditionRow } from "@/lib/transactions/rule-conditions";
import { FieldError, useFieldBinding } from "../forms/form-state";
import { SelectField } from "../forms/select-field";

/** Connects a rule condition's validation, sorting and group editing controls. */
export const ConditionRow = ({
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
}): ReactElement => {
    const binding = useFieldBinding({
        name: `condition-${row.id}`,
        label: `Condition ${index + 1}`,
        value: row.phrase,
        required: true,
        validate: (value) =>
            String(value).trim().length < 2
                ? "Use at least 2 characters."
                : undefined,
    });
    const errorId = `condition-${row.id}-error`;

    // Keep the sort handle available to keyboard and pointer interactions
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
                "relative flex items-center gap-1 border-x border-kumo-line bg-kumo-tint/30 px-1 py-1.5 sm:gap-2 sm:px-2",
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
                size="sm"
                shape="square"
                aria-label={`Move condition ${index + 1}`}
                disabled={count === 1}
                className="size-8 shrink-0 cursor-grab touch-none text-kumo-subtle active:cursor-grabbing"
            >
                <IconGripVertical className="size-4" aria-hidden="true" />
            </Button>

            <div className="w-18 shrink-0">
                {index === 0 ? (
                    <span className="block px-2 text-xs font-semibold text-kumo-subtle">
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
                        className="h-10! min-h-10! px-2! text-xs! font-semibold"
                    >
                        <option value="AND">AND</option>

                        <option value="OR">OR</option>
                    </SelectField>
                )}
            </div>

            <div className="min-w-0 flex-1">
                <InputGroup className="h-11 bg-background">
                    <InputGroupInput
                        ref={binding.ref}
                        aria-invalid={binding.error ? true : undefined}
                        onInput={(event) =>
                            binding.change(event.currentTarget.value)
                        }
                        onBlur={binding.blur}
                        data-condition-input={row.id}
                        aria-label={`Condition ${index + 1}`}
                        aria-describedby={[helpId, binding.error && errorId]
                            .filter(Boolean)
                            .join(" ")}
                        name={
                            index === 0 ? "pattern" : `condition-${index + 1}`
                        }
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

                <FieldError id={errorId} message={binding.error} />
            </div>
        </li>
    );
};
