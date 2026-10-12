import { budgetItemsSaveSchema } from "@repo/database/budget/editor-schemas";
import {
    billRuleInput,
    transactionIdentityInput,
} from "@repo/database/budget-matching/inputs";
import { billMatchingCommandSchema } from "@repo/database/budget-matching/schemas";
import type { BillMatchingRule } from "@repo/database/budget-matching/types";
import { recordLink } from "@repo/database/records/links";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { readBillRulesInTransaction } = await import(
    "@repo/database/budget-matching/read"
);

const rule: BillMatchingRule = {
    id: "01M4QMYT73B7FANB0FQAXJ2601",
    sourceKey: "budget:01M4QMYT73B7FANB0FQAXJ2602",
    name: "Internet",
    enabled: true,
    currency: "AUD",
    merchantId: null,
    merchantName: "Provider",
    amount: 100,
    amountTolerance: 0,
    intervalDays: 30,
    intervalToleranceDays: 5,
    descriptionKeywords: [],
    links: { source: recordLink("budget", "01M4QMYT73B7FANB0FQAXJ2602") },
    seedTransactions: [
        {
            connectionId: "01M4QMYT73B7FANB0FQAXJ2603",
            accountId: "01M4QMYT73B7FANB0FQAXJ2604",
            transactionId: "01M4QMYT73B7FANB0FQAXJ2605",
            links: {
                account: recordLink("account", "01M4QMYT73B7FANB0FQAXJ2604"),
            },
        },
    ],
};
const requestId = "413e51c4-6f9f-43d6-bf4a-6a8c23d4ac72";

describe("bill record links", () => {
    it("serializes a read DTO into standalone and bulk save inputs", () => {
        const input = billRuleInput(rule);
        expect(input).not.toHaveProperty("links");
        expect(input.seedTransactions[0]).not.toHaveProperty("links");
        expect(
            billMatchingCommandSchema.parse({
                action: "rule.save",
                requestId,
                rule: input,
            }).action,
        ).toBe("rule.save");
        expect(
            budgetItemsSaveSchema.parse({
                action: "items.save",
                requestId,
                expectedRevision: "1",
                items: [],
                matchingRules: [input],
                categoryOrder: [],
                itemOrder: [],
            }).matchingRules,
        ).toEqual([input]);
        expect(transactionIdentityInput(rule.seedTransactions[0])).toEqual({
            connectionId: "01M4QMYT73B7FANB0FQAXJ2603",
            accountId: "01M4QMYT73B7FANB0FQAXJ2604",
            transactionId: "01M4QMYT73B7FANB0FQAXJ2605",
        });
        expect(
            billMatchingCommandSchema.safeParse({
                action: "rule.save",
                requestId,
                rule,
            }).success,
        ).toBe(false);
    });

    it("emits source and seed account links after strict stored-rule validation", async () => {
        const stored = {
            id: rule.id,
            source_key: rule.sourceKey,
            name: rule.name,
            enabled: true,
            currency: "AUD",
            conditions: {
                merchantId: null,
                merchantName: "Provider",
                amount: 100,
                amountTolerance: 0,
                intervalDays: 30,
                intervalToleranceDays: 5,
                descriptionKeywords: [],
            },
            seed_transactions: rule.seedTransactions.map(
                transactionIdentityInput,
            ),
            source_name: "Internet",
            source_issue: null,
        };
        const sql = vi
            .fn()
            .mockResolvedValue([stored]) as unknown as Parameters<
            typeof readBillRulesInTransaction
        >[0];
        const [result] = await readBillRulesInTransaction(sql, "owner");
        expect(result.rule.links).toEqual(rule.links);
        expect(result.rule.seedTransactions[0].links).toEqual(
            rule.seedTransactions[0].links,
        );
        expect(billRuleInput(result.rule)).toEqual(billRuleInput(rule));
    });
});
