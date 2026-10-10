import { applyRules } from "@repo/database/transactions/classification";
import {
    formatRuleConditions,
    matchesRuleConditions,
    readRuleConditions,
    ruleConditionsSchema,
} from "@repo/database/transactions/rule-conditions";
import { transactionCommand } from "@repo/database/transactions/schemas";
import type {
    Transaction,
    TransactionRule,
} from "@repo/database/transactions/types";
import { describe, expect, it } from "vitest";

const rule: TransactionRule = {
    id: "0b8b91d8-f132-4af2-a668-555fe53270ff",
    name: "Internet bills",
    pattern: "telco",
    category: "Utilities",
    direction: "expense",
    isTransfer: false,
    enabled: true,
};
const transaction: Transaction = {
    id: "payment",
    connectionId: "connection",
    accountId: "account",
    accountName: "Everyday",
    date: "2026-10-10",
    merchant: "Telco",
    merchantId: null,
    description: "Mobile bill",
    amount: -50,
    currency: "AUD",
    status: "posted",
    category: "Uncategorised",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
};

describe("transaction rule condition groups", () => {
    it("reads legacy rules while failing closed for any malformed explicit alternative", () => {
        expect(readRuleConditions(undefined, "telco")).toEqual([["telco"]]);
        expect(readRuleConditions(null, "telco")).toEqual([["telco"]]);
        expect(readRuleConditions([["telco"], []], "telco")).toEqual([]);
        expect(readRuleConditions([["telco"], [false]], "telco")).toEqual([]);
        expect(
            matchesRuleConditions("telco", {
                pattern: "telco",
                conditions: [],
            }),
        ).toBe(false);
        expect(readRuleConditions(null, "")).toEqual([]);
    });
    it("preserves historical SQL-authored literal patterns with longer UTF-16 lengths", () => {
        const pattern = "😀".repeat(160);
        expect(readRuleConditions(null, pattern)).toEqual([[pattern]]);
        expect(matchesRuleConditions(pattern, { pattern })).toBe(true);
        expect(matchesRuleConditions(" bill ", { pattern: " bill " })).toBe(
            true,
        );
        expect(matchesRuleConditions("bill", { pattern: " bill " })).toBe(
            false,
        );
    });
    it("matches literal punctuation and trims Unicode whitespace consistently", () => {
        const literal = {
            pattern: "10%_",
            conditions: [["\u00a010%_\u00a0", "[bill]"]],
        };
        expect(matchesRuleConditions("10%_ [BILL]", literal)).toBe(true);
        expect(matchesRuleConditions("10xx bill", literal)).toBe(false);
        expect(ruleConditionsSchema.safeParse([["😀"]]).success).toBe(true);
        expect(
            ruleConditionsSchema.safeParse([["😀".repeat(81)]]).success,
        ).toBe(false);
    });
    it("formats logical groups clearly without displaying malformed conditions as a legacy rule", () => {
        expect(formatRuleConditions(rule)).toBe("“telco”");
        expect(
            formatRuleConditions({
                ...rule,
                conditions: [["telco", "bill"], ["fibre"]],
            }),
        ).toBe("(“telco” AND “bill”) OR “fibre”");
        expect(formatRuleConditions({ ...rule, conditions: [] })).toBe("");
    });
    it("requires every phrase in an AND group without falling back to its first phrase", () => {
        const grouped = { ...rule, conditions: [["telco", "broadband"]] };
        expect(applyRules(transaction, [grouped]).categorisedBy).toBe("bank");
        expect(
            applyRules({ ...transaction, description: "BROADBAND bill" }, [
                grouped,
            ]).categorisedBy,
        ).toBe("rule");
    });
    it("matches OR alternatives and preserves direction, disabled and manual precedence", () => {
        const grouped = {
            ...rule,
            conditions: [
                ["telco", "broadband"],
                ["mobile", "bill"],
            ],
        };
        expect(applyRules(transaction, [grouped]).category).toBe("Utilities");
        expect(
            applyRules({ ...transaction, amount: 50 }, [grouped]).categorisedBy,
        ).toBe("bank");
        expect(
            applyRules(transaction, [{ ...grouped, enabled: false }])
                .categorisedBy,
        ).toBe("bank");
        expect(
            applyRules({ ...transaction, categorisedBy: "you" }, [grouped])
                .categorisedBy,
        ).toBe("you");
    });
    it("skips a partial first rule and applies the first complete matching rule", () => {
        const partial = { ...rule, conditions: [["telco", "broadband"]] };
        const matching = {
            ...rule,
            category: "Telephone",
            conditions: [["mobile", "bill"]],
        };
        expect(
            applyRules(transaction, [
                partial,
                matching,
                { ...matching, category: "Other" },
            ]).category,
        ).toBe("Telephone");
    });
    it("normalizes phrases and the legacy pattern at the save boundary", () => {
        const parsed = transactionCommand.parse({
            action: "rule.save",
            rule: {
                ...rule,
                conditions: [["  BROADBAND  ", " bill "], [" fibre "]],
            },
        });
        expect(parsed).toMatchObject({
            rule: {
                pattern: "BROADBAND",
                conditions: [["BROADBAND", "bill"], ["fibre"]],
            },
        });
    });
    it("normalizes legacy saves to one group and accepts null as a legacy payload", () => {
        for (const legacy of [rule, { ...rule, conditions: null }]) {
            expect(
                transactionCommand.parse({ action: "rule.save", rule: legacy }),
            ).toMatchObject({ rule: { conditions: [["telco"]] } });
        }
    });
    it.each([
        [],
        [[]],
        [["a"]],
        [["  "]],
        [["x".repeat(161)]],
        [[42]],
        ["telco"],
        {},
        [["telco"], []],
        [Array.from({ length: 21 }, () => "ok")],
    ])("rejects malformed or unbounded explicit groups: %j", (conditions) => {
        expect(
            transactionCommand.safeParse({
                action: "rule.save",
                rule: { ...rule, conditions },
            }).success,
        ).toBe(false);
    });
    it("enforces the total phrase bound across groups", () => {
        const conditions = Array.from({ length: 10 }, () => ["telco", "bill"]);
        expect(
            transactionCommand.safeParse({
                action: "rule.save",
                rule: { ...rule, conditions },
            }).success,
        ).toBe(true);
        expect(
            transactionCommand.safeParse({
                action: "rule.save",
                rule: { ...rule, conditions: [...conditions, ["other"]] },
            }).success,
        ).toBe(false);
    });
});
