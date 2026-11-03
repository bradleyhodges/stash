import assert from "node:assert/strict";
import { test } from "node:test";
import { wealthPreferencesSchema } from "@repo/shared/wealth/preferences-schema";
import { cashFlowFilters } from "../transactions/cash-flow";
import { transactionCommand } from "../transactions/schemas";

test("cash-flow and wealth preferences reject unexpected fields", () => {
    const filters = { from: "2026-10-01", to: "2026-10-18" };
    assert.equal(cashFlowFilters.safeParse(filters).success, true);
    assert.equal(
        cashFlowFilters.safeParse({ ...filters, unexpected: true }).success,
        false,
    );
    const preferences = { useHistoricalRateScenarios: false };
    assert.deepEqual(wealthPreferencesSchema.parse(preferences), preferences);
    assert.equal(
        wealthPreferencesSchema.safeParse({ ...preferences, unexpected: true })
            .success,
        false,
    );
});

test("transaction commands retain strict envelopes and rule normalization", () => {
    const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
    const rule = {
        id,
        name: "Groceries",
        pattern: "market",
        category: "Groceries",
        direction: "expense",
        isTransfer: false,
        enabled: true,
    };
    const save = { action: "rule.save", rule };
    assert.deepEqual(transactionCommand.parse(save), {
        ...save,
        rule: { ...rule, conditions: [["market"]] },
    });
    assert.equal(
        transactionCommand.safeParse({
            ...save,
            rule: { ...rule, unexpected: true },
        }).success,
        false,
    );
    for (const command of [
        save,
        { action: "rule.delete", id },
        { action: "recurring.accept", key: "a".repeat(64) },
        { action: "recurring.dismiss", key: "b".repeat(64) },
    ]) {
        assert.equal(transactionCommand.safeParse(command).success, true);
        assert.equal(
            transactionCommand.safeParse({ ...command, unexpected: true })
                .success,
            false,
        );
    }
});
