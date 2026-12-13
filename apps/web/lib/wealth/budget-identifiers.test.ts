import {
    privateBudgetCommand,
    privateMatchingCommand,
    publicAllocationPlan,
    publicBudgetCommand,
    publicBudgetResult,
    publicMatchingCommand,
    publicMatchingResult,
    publicMatchingRule,
    publicMatchingState,
} from "@repo/database/records/wire/budget";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import type { BudgetPlanCommand } from "@repo/shared/budget/schemas";
import type { BillMatchingRule } from "@repo/shared/budget-matching/types";
import { toPublicId } from "@repo/shared/records/identifiers";
import { describe, expect, it } from "vitest";

import {
    billMatchingCommandSchema,
    budgetPlanCommandSchema,
} from "./budget-schemas";

const raw = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const requestId = "66f3424a-349c-459f-81d4-bbfc224a2c62";
const id = (kind: Parameters<typeof toPublicId>[0]) => toPublicId(kind, raw);
const rule: BillMatchingRule = {
    id: raw,
    sourceKey: `budget:${raw}`,
    name: "Power",
    enabled: true,
    currency: "AUD",
    merchantId: raw,
    merchantName: null,
    amount: 20,
    amountTolerance: 1,
    intervalDays: null,
    intervalToleranceDays: 0,
    descriptionKeywords: [],
    seedTransactions: [
        { connectionId: raw, accountId: raw, transactionId: raw },
    ],
};
const allocation = {
    id: raw,
    name: "Savings",
    preset: "custom" as const,
    mode: "fixed" as const,
    amount: 5,
    accountId: raw,
    goalId: raw,
    enabled: true,
};
const budget = {
    id: raw,
    name: "Power",
    direction: "expense" as const,
    amount: 20,
    currency: "AUD",
    frequency: "month" as const,
    nextDue: "2026-10-12",
};

describe("budget public identifiers", () => {
    it("round-trips every mutation with synthetic source keys and nested batch references", () => {
        const accountRule = {
            ...rule,
            transfersOnly: true,
            fromAccountIds: [raw],
            toAccountIds: ["01M4QMYT73B7FANB0FQAXJ2601"],
        };
        const commands: BudgetPlanCommand[] = [
            {
                action: "calendar.save",
                requestId,
                preferences: {
                    sourceKey: `budget:${raw}`,
                    showInBillsCalendar: false,
                    notifyUpcomingPayments: true,
                },
            },
            { action: "preferences.save", requestId, showCents: true },
            {
                action: "preferences.save",
                requestId,
                paydaySource: "all:fortnight",
            },
            {
                action: "preferences.save",
                requestId,
                paydaySource: "all:month",
            },
            {
                action: "preferences.save",
                requestId,
                paydaySource: `employment:${raw}`,
            },
            {
                action: "assignment.save",
                requestId,
                assignment: {
                    sourceKey: `budget:${raw}`,
                    fundingSourceKey: `employment:${raw}`,
                    accountId: raw,
                    category: "Bills",
                    merchant: "Power",
                },
            },
            { action: "allocation.save", requestId, allocation },
            { action: "allocation.archive", requestId, id: raw },
            {
                action: "items.save",
                requestId,
                expectedRevision: "initial",
                items: [
                    {
                        sourceKey: `budget:${raw}`,
                        fundingSourceKey: `employment:${raw}`,
                        accountId: raw,
                        category: "Bills",
                        merchant: "Power",
                        priority: "essential",
                        budget,
                    },
                ],
                categoryOrder: ["Bills"],
                itemOrder: [`budget:${raw}`],
                matchingRules: [accountRule],
            },
        ];
        for (const command of commands) {
            const wire = publicBudgetCommand(command);
            expect(privateBudgetCommand(wire)).toEqual(command);
            expect(budgetPlanCommandSchema.parse(wire)).toEqual(wire);
        }
        const wire = publicMatchingCommand({
            action: "rule.save",
            requestId,
            rule: accountRule,
        });
        if (wire.action !== "rule.save")
            throw new Error("Expected rule save command");
        expect(wire.rule.fromAccountIds).toEqual([id("account")]);
        expect(wire.rule.toAccountIds).toEqual([
            "account_01M4QMYT73B7FANB0FQAXJ2601",
        ]);
        expect(privateMatchingCommand(wire)).toEqual({
            action: "rule.save",
            requestId,
            rule: accountRule,
        });
        expect(billMatchingCommandSchema.parse(wire)).toEqual(wire);
        const suggest = publicMatchingCommand({
            action: "suggest",
            transactionIds: rule.seedTransactions,
        });
        expect(billMatchingCommandSchema.parse(suggest)).toEqual(suggest);
    });
    it("rejects raw, wrong-family and mismatched source IDs before the writer", () => {
        const wire = publicMatchingRule(rule);
        for (const sourceKey of [
            `budget:${raw}`,
            `budget:${id("liability")}`,
            `budget:${id("budget")}:extra`,
        ])
            expect(
                billMatchingCommandSchema.safeParse({
                    action: "rule.save",
                    requestId,
                    rule: { ...wire, sourceKey },
                }).success,
            ).toBe(false);
        for (const accountId of [raw, id("goal")])
            expect(
                budgetPlanCommandSchema.safeParse({
                    action: "allocation.save",
                    requestId,
                    allocation: {
                        ...allocation,
                        id: id("allocation"),
                        goalId: id("goal"),
                        accountId,
                    },
                }).success,
            ).toBe(false);
        expect(
            billMatchingCommandSchema.safeParse({
                action: "suggest",
                transactionIds: [
                    {
                        connectionId: id("connection"),
                        accountId: id("account"),
                        transactionId: raw,
                    },
                ],
            }).success,
        ).toBe(false);
    });
    it("encodes plan records, matching status, ordering and related choices", () => {
        const plan: AllocationPlan = {
            asOf: "2026-10-12",
            currency: "AUD",
            entries: [
                {
                    id: `budget:${raw}`,
                    sourceId: raw,
                    source: "budget",
                    name: "Power",
                    detail: "",
                    href: `/budget/${raw}`,
                    direction: "expense",
                    currency: "AUD",
                    amount: 20,
                    frequency: "month",
                    monthlyAmount: 20,
                    startDate: null,
                    endDate: null,
                    active: true,
                    schedule: null,
                    issue: null,
                    budget,
                    category: "Bills",
                    merchant: "Power",
                    accountId: raw,
                    fundingSourceKey: `employment:${raw}`,
                    matching: {
                        status: "paid",
                        ruleId: raw,
                        transactionCount: 1,
                        amount: 20,
                        lastPaidDate: "2026-10-12",
                    },
                    links: {
                        source: {
                            type: "budget",
                            id: raw,
                            href: `/budget/${raw}`,
                        },
                    },
                },
            ],
            monthlyIncome: 100,
            monthlyExpenses: 20,
            annualIncome: 1200,
            annualExpenses: 240,
            monthlyAvailable: 80,
            incomplete: false,
            excludedCurrencies: [],
            monthlySavings: 5,
            monthlyUnallocated: 75,
            allocations: [
                {
                    ...allocation,
                    monthlyAmount: 5,
                    issue: null,
                    goalName: "Holiday",
                    goalRemaining: 10,
                },
            ],
            accounts: [
                {
                    id: raw,
                    name: "Everyday",
                    currency: "AUD",
                    institution: null,
                    type: "checking",
                },
            ],
            goals: [
                {
                    id: raw,
                    name: "Holiday",
                    currency: "AUD",
                    targetAmount: 100,
                    savedAmount: 90,
                    targetDate: null,
                },
            ],
            categories: [
                {
                    id: raw,
                    name: "Bills",
                    group: "Living",
                    icon: null,
                    colour: null,
                },
            ],
            editor: {
                revision: "hash",
                categoryOrder: ["Bills"],
                itemOrder: [`budget:${raw}`],
                visibleColumns: [],
                showCategoryTotals: true,
                showCents: true,
                paydaySource: `employment:${raw}`,
            },
        };
        const wire = publicAllocationPlan(plan);
        expect(wire.entries[0]).toMatchObject({
            id: `budget:${id("budget")}`,
            sourceId: id("budget"),
            accountId: id("account"),
            fundingSourceKey: `employment:${id("employment")}`,
            budget: { id: id("budget") },
            matching: { ruleId: id("matching_rule") },
            links: { source: { id: id("budget") } },
        });
        expect(wire.editor?.itemOrder).toEqual([`budget:${id("budget")}`]);
        expect(wire.editor?.paydaySource).toBe(
            `employment:${id("employment")}`,
        );
        expect(wire.allocations[0]).toMatchObject({
            id: id("allocation"),
            accountId: id("account"),
            goalId: id("goal"),
        });
        expect(wire.accounts[0].id).toBe(id("account"));
        expect(wire.goals[0].id).toBe(id("goal"));
        expect(wire.categories?.[0].id).toBe(id("category"));
        expect(publicAllocationPlan(wire)).toEqual(wire);
    });
    it("converts dictionary keys and response IDs without leaking owner keys", () => {
        expect(
            publicMatchingState({
                rules: [rule],
                sourceIssues: { [raw]: "Unavailable" },
            }),
        ).toMatchObject({
            sourceIssues: { [id("matching_rule")]: "Unavailable" },
            rules: [
                {
                    id: id("matching_rule"),
                    seedTransactions: [
                        {
                            connectionId: id("connection"),
                            accountId: id("account"),
                            transactionId: id("txn"),
                        },
                    ],
                },
            ],
        });
        expect(publicMatchingResult({ success: true, id: raw })).toEqual({
            success: true,
            id: id("matching_rule"),
        });
        expect(publicMatchingResult(rule)).toMatchObject({
            merchantId: id("merchant"),
        });
        expect(
            publicBudgetResult(
                { action: "preferences.save", requestId, showCents: true },
                { success: true, id: "auth-user" },
            ),
        ).toEqual({ success: true });
        expect(
            publicBudgetResult(
                { action: "allocation.save", requestId, allocation },
                { success: true, id: raw },
            ),
        ).toEqual({ success: true, id: id("allocation") });
    });
});
