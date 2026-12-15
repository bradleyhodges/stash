import { describe, expect, it, vi } from "vitest";
import {
    conditionGroups,
    moveRuleCondition,
    removeRuleCondition,
    ruleConditionRows,
} from "./rule-conditions";

describe("condition editor groups", () => {
    it("keeps duplicate phrases independently editable without crypto.randomUUID", ({
        onTestFinished,
    }) => {
        vi.stubGlobal("crypto", {
            getRandomValues: crypto.getRandomValues.bind(crypto),
        });
        onTestFinished(() => {
            vi.unstubAllGlobals();
        });

        const rows = ruleConditionRows({
            pattern: "Rent",
            conditions: [["Rent"], ["Rent"]],
        });

        expect(rows).toHaveLength(2);
        expect(rows[0].id).not.toBe(rows[1].id);
    });

    it("keeps alternative groups separate when removing their first phrase", () => {
        const rows = ruleConditionRows({
            pattern: "Alpha",
            conditions: [["Alpha"], ["Beta", "Charlie"], ["Delta"]],
        });
        expect(conditionGroups(removeRuleCondition(rows, 1))).toEqual([
            ["Alpha"],
            ["Charlie"],
            ["Delta"],
        ]);
        expect(conditionGroups(removeRuleCondition(rows, 0))).toEqual([
            ["Beta", "Charlie"],
            ["Delta"],
        ]);
        expect(conditionGroups(removeRuleCondition(rows, 3))).toEqual([
            ["Alpha"],
            ["Beta", "Charlie"],
        ]);
        const only = ruleConditionRows({ pattern: "Alpha" });
        expect(removeRuleCondition(only, 0)).toBe(only);
    });
    it("round-trips a legacy phrase and an expression with AND precedence", () => {
        expect(
            conditionGroups(ruleConditionRows({ pattern: "Mortgage" })),
        ).toEqual([["Mortgage"]]);
        const groups = [
            ["Mortgage", "Transfer"],
            ["Loan"],
            ["Bank", "Interest"],
        ];
        const rows = ruleConditionRows({
            pattern: "Mortgage",
            conditions: groups,
        });
        expect(rows.map((row) => row.join)).toEqual([
            "AND",
            "AND",
            "OR",
            "OR",
            "AND",
        ]);
        expect(new Set(rows.map((row) => row.id)).size).toBe(5);
        expect(conditionGroups(rows)).toEqual(groups);
    });
    it("moves phrases into another group without losing phrases or changing join positions", () => {
        const rows = ruleConditionRows({
            pattern: "Mortgage",
            conditions: [["Mortgage", "Transfer"], ["Loan"]],
        });
        const moved = moveRuleCondition(rows, 2, 1);
        expect(conditionGroups(moved)).toEqual([
            ["Mortgage", "Loan"],
            ["Transfer"],
        ]);
        expect(moved.map((row) => row.id)).toEqual([
            rows[0].id,
            rows[2].id,
            rows[1].id,
        ]);
        expect(conditionGroups(moveRuleCondition(moved, 0, 2))).toEqual([
            ["Loan", "Transfer"],
            ["Mortgage"],
        ]);
        expect(conditionGroups(rows)).toEqual([
            ["Mortgage", "Transfer"],
            ["Loan"],
        ]);
    });
    it("retains incomplete conditions for validation instead of broadening the rule", () => {
        const rows = ruleConditionRows({
            pattern: "Mortgage",
            conditions: [["Mortgage", "Transfer"]],
        });
        rows[1].phrase = "  ";
        expect(conditionGroups(rows)).toEqual([["Mortgage", ""]]);
        expect(conditionGroups(ruleConditionRows())).toEqual([[""]]);
        expect(moveRuleCondition(rows, -1, 2)).toBe(rows);
    });
});
