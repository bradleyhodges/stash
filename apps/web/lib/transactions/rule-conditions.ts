import { arrayMove } from "@dnd-kit/helpers";
import { readRuleConditions } from "@repo/database/transactions/rule-conditions";
import { randomUUID } from "@/lib/random-uuid";
import type { TransactionRule } from "./types";

export interface RuleConditionRow {
    id: string;
    phrase: string;
    join: "AND" | "OR";
}

/** Give editor rows stable identities without persisting UI state in a rule. */
export function ruleConditionRows(
    rule?: Pick<TransactionRule, "pattern" | "conditions">,
): RuleConditionRow[] {
    const groups = rule
        ? readRuleConditions(rule.conditions, rule.pattern)
        : [[""]];

    return (groups.length ? groups : [[""]]).flatMap((group, groupIndex) =>
        group.map((phrase, index) => ({
            id: randomUUID(),
            phrase,
            join:
                groupIndex > 0 && index === 0
                    ? ("OR" as const)
                    : ("AND" as const),
        })),
    );
}

/** AND binds more tightly than OR; never drop blank rows and broaden a rule. */
export function conditionGroups(rows: RuleConditionRow[]): string[][] {
    const groups: string[][] = [];
    for (const row of rows) {
        if (!groups.length || row.join === "OR") groups.push([]);
        groups[groups.length - 1].push(row.phrase.trim());
    }

    return groups;
}

/** Removing a group's first phrase must not merge its remaining phrases into another group. */
export function removeRuleCondition(
    rows: RuleConditionRow[],
    index: number,
): RuleConditionRow[] {
    if (rows.length <= 1 || index < 0 || index >= rows.length) return rows;
    const next = rows.filter((_, position) => position !== index);
    if (rows[index].join === "OR" && rows[index + 1]?.join === "AND") {
        next[index] = { ...next[index], join: "OR" };
    }
    next[0] = { ...next[0], join: "AND" };

    return next;
}

/** Move phrases between positions while retaining the visible AND/OR joins. */
export function moveRuleCondition(
    rows: RuleConditionRow[],
    from: number,
    to: number,
): RuleConditionRow[] {
    if (
        from === to ||
        from < 0 ||
        to < 0 ||
        from >= rows.length ||
        to >= rows.length
    )
        return rows;

    return arrayMove(rows, from, to).map((row, index) => ({
        ...row,
        join: rows[index].join,
    }));
}
