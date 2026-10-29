import {
    classifyReceipt,
    type ReceiptCandidate,
    receiptDate,
    receiptTotals,
    sourceKey,
    targetKey,
} from "@repo/database/income/matching";
import { stripeMajor } from "@repo/database/stripe/money";
import { describe, expect, it } from "vitest";

import type { IncomeRule, IncomeTarget } from "./types";

const receipt: ReceiptCandidate = {
    source: {
        provider: "bank",
        connectionId: "connection",
        accountId: "bank",
        transactionId: "receipt",
    },
    providerAccount: "bank",
    accountName: "Bank",
    date: "2026-10-01",
    description: "  payroll  ",
    customerId: null,
    metadata: {},
    currency: "AUD",
    amount: 10.1,
    fee: 0,
    net: 10.1,
    kind: "income",
    observedAt: "2026-10-01T00:00:00Z",
};
const rule: IncomeRule = {
    id: "rule",
    name: "Salary",
    provider: "bank",
    field: "description",
    metadataKey: null,
    match: "exact",
    pattern: "PAYROLL",
    connectionId: null,
    accountId: null,
    target: { type: "employment", id: "job" },
    enabled: true,
};
const targets = new Map([
    [
        targetKey("employment", "job"),
        { currency: "AUD", account: "bank", name: "Employer" },
    ],
]);
describe("cached income matching", () => {
    it("requires destination currency, account and provider scope", () => {
        expect(
            classifyReceipt(receipt, [rule], new Map(), targets).classification,
        ).toBe("automatic");
        expect(
            classifyReceipt(
                { ...receipt, currency: "USD" },
                [rule],
                new Map(),
                targets,
            ).classification,
        ).toBe("unassigned");
        expect(
            classifyReceipt(
                receipt,
                [{ ...rule, connectionId: "foreign" }],
                new Map(),
                targets,
            ).classification,
        ).toBe("unassigned");
        expect(
            classifyReceipt(
                {
                    ...receipt,
                    source: {
                        ...receipt.source,
                        provider: "bank",
                        accountId: "other",
                    },
                },
                [rule],
                new Map(),
                targets,
            ).classification,
        ).toBe("unassigned");
    });
    it("keeps duplicate rules ambiguous and lets manual assignments override them", () => {
        const rules = [rule, { ...rule, id: "second" }];
        const ambiguous = classifyReceipt(receipt, rules, new Map(), targets);
        expect(ambiguous).toMatchObject({
            classification: "ambiguous",
            target: null,
            matchingRuleIds: ["rule", "second"],
        });
        const manual = new Map<string, IncomeTarget>([
            [sourceKey(receipt.source), { type: "ignore" }],
        ]);
        expect(
            classifyReceipt(receipt, rules, manual, targets).classification,
        ).toBe("ignored");
        expect(
            receiptTotals([classifyReceipt(receipt, rules, manual, targets)]),
        ).toEqual([]);
    });
    it("treats metadata as case sensitive and customer IDs as exact", () => {
        const stripe = {
            ...receipt,
            source: {
                provider: "stripe" as const,
                connectionId: "stripe",
                transactionId: "receipt",
            },
            providerAccount: "acct_fixture",
            metadata: { property: "Main Road" },
            customerId: "cus_fixture",
        };
        expect(
            classifyReceipt(
                stripe,
                [
                    {
                        ...rule,
                        provider: "stripe",
                        field: "metadata",
                        metadataKey: "property",
                        pattern: "main road",
                    },
                ],
                new Map(),
                targets,
            ).classification,
        ).toBe("unassigned");
        expect(
            classifyReceipt(
                stripe,
                [
                    {
                        ...rule,
                        provider: "stripe",
                        field: "customerId",
                        pattern: "cus_fixture",
                    },
                ],
                new Map(),
                targets,
            ).classification,
        ).toBe("automatic");
    });
    it("sums received, refunds and fees without floating-point drift", () => {
        const income = classifyReceipt(
            { ...receipt, amount: 0.1, net: 0.1 },
            [],
            new Map(),
            targets,
        );
        const other = { ...income, amount: 0.2, net: 0.2 };
        const refund = {
            ...income,
            kind: "refund" as const,
            amount: -0.1,
            net: -0.12,
            fee: 0.02,
        };
        const fee = {
            ...income,
            kind: "fee" as const,
            amount: -0.03,
            net: -0.03,
        };
        expect(receiptTotals([income, other, refund, fee])[0]).toMatchObject({
            received: 0.3,
            refunds: 0.1,
            fees: 0.05,
            net: 0.15,
            count: 4,
        });
    });
    it("preserves Stripe denomination exceptions and rejects unknown money", () => {
        expect(stripeMajor(100, "ISK")).toBe(1);
        expect(stripeMajor(100, "UGX")).toBe(1);
        expect(stripeMajor(100, "MGA")).toBe(100);
        expect(stripeMajor(100, "ZZZ")).toBeNull();
    });
    it("uses Perth dates and rejects malformed or unzoned provider dates", () => {
        expect(receiptDate("2026-09-30T16:30:00Z")).toBe("2026-10-01");
        expect(receiptDate("2026-02-30")).toBeNull();
        expect(receiptDate("2026-10-01T12:00:00")).toBeNull();
    });
});
