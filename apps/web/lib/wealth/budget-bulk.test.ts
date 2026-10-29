import { createHash } from "node:crypto";

import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { budgetItemsSaveSchema } from "@repo/database/budget/editor-schemas";
import { describe, expect, it } from "vitest";

import { applyBudgetBulkAction } from "./budget-bulk";
import {
    createBudgetDraft,
    draftChanged,
    previewBudgetDraft,
    setDraftItem,
} from "./budget-editor";

const testId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

function fixture() {
    const plan = allocateBudget(
        composeBudgetPlan(
            {
                budgets: ["income", "first", "second", "third"].map((id) => ({
                    id: testId(id),
                    name: id,
                    direction: id === "income" ? "income" : "expense",
                    amount: id === "income" ? 1000 : 100,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-10-01",
                })),
                employments: [],
                rentals: [],
                liabilities: [],
            },
            "2026-10-12",
        ),
        [],
        [],
        [],
        [],
    );
    plan.categories = ["Groceries", "Insurance"].map((name) => ({
        id: testId(name),
        name,
        group: "Group",
        colour: null,
        icon: null,
    }));
    const draft = createBudgetDraft(plan);
    draft.items = draft.items.map((item) => ({
        ...item,
        category:
            item.sourceKey === `budget:${testId("third")}`
                ? "Insurance"
                : "Groceries",
        fundingSourceKey:
            item.sourceKey === `budget:${testId("income")}`
                ? null
                : `budget:${testId("income")}`,
    }));
    draft.itemOrder = [
        `budget:${testId("income")}`,
        `budget:${testId("first")}`,
        `budget:${testId("second")}`,
        `budget:${testId("third")}`,
    ];

    return draft;
}

describe("bulk budget draft actions", () => {
    it("moves selected rows together to the end of a category without losing their order", () => {
        const draft = fixture();
        const moved = applyBudgetBulkAction(
            draft,
            [`budget:${testId("second")}`, `budget:${testId("first")}`],
            { type: "category", category: "Insurance" },
        );
        expect(
            moved.items
                .filter((item) => item.category === "Insurance")
                .map((item) => item.sourceKey),
        ).toEqual([
            `budget:${testId("first")}`,
            `budget:${testId("second")}`,
            `budget:${testId("third")}`,
        ]);
        expect(moved.itemOrder).toEqual([
            `budget:${testId("income")}`,
            `budget:${testId("third")}`,
            `budget:${testId("first")}`,
            `budget:${testId("second")}`,
        ]);
        expect(
            applyBudgetBulkAction(moved, [`budget:${testId("first")}`], {
                type: "category",
                category: "Insurance",
            }),
        ).toBe(moved);
        expect(
            applyBudgetBulkAction(draft, [`budget:${testId("first")}`], {
                type: "category",
                category: "Missing",
            }),
        ).toBe(draft);
    });
    it("changes only selected priorities and never mutates the original", () => {
        const draft = fixture();
        const changed = applyBudgetBulkAction(
            draft,
            [`budget:${testId("first")}`, `budget:${testId("second")}`],
            { type: "priority", priority: "essential" },
        );
        expect(changed.items.map((item) => item.priority)).toEqual([
            "flexible",
            "essential",
            "essential",
            "flexible",
        ]);
        expect(draft.items.every((item) => item.priority === "flexible")).toBe(
            true,
        );
    });
    it("stages deletion, clears funding references, and immediately recalculates totals", () => {
        const draft = fixture();
        draft.matchingRules = [
            {
                id: testId("00000000-0000-4000-8000-000000000002"),
                sourceKey: `budget:${testId("first")}`,
                name: "First bill",
                currency: "AUD",
                enabled: true,
                merchantId: null,
                merchantName: "Acme",
                amount: null,
                amountTolerance: 0,
                intervalDays: null,
                intervalToleranceDays: 0,
                descriptionKeywords: [],
                seedTransactions: [],
            },
        ];
        const removed = applyBudgetBulkAction(
            draft,
            [`budget:${testId("income")}`, `budget:${testId("first")}`],
            { type: "delete" },
        );
        expect(removed.deletedBudgetIds).toEqual([
            testId("income"),
            testId("first"),
        ]);
        expect(removed.itemOrder).toEqual([
            `budget:${testId("second")}`,
            `budget:${testId("third")}`,
        ]);
        expect(removed.matchingRules).toEqual([]);
        expect(
            removed.items.every((item) => item.fundingSourceKey === null),
        ).toBe(true);
        expect(previewBudgetDraft(removed).monthlyExpenses).toBe(200);
        expect(previewBudgetDraft(removed).monthlyIncome).toBe(0);
        expect(draftChanged(removed)).toBe(true);
    });
    it("removing a new unsaved item does not send a server deletion or dirty the original draft", () => {
        const draft = createBudgetDraft(fixture().base);
        const budget = draft.items[1].budget;
        if (!budget) throw new Error("Missing manual budget fixture");
        const created = setDraftItem(draft, {
            ...draft.items[1],
            sourceKey: `budget:${testId("new")}`,
            budget: { ...budget, id: testId("new") },
        });
        const removed = applyBudgetBulkAction(
            created,
            [`budget:${testId("new")}`],
            {
                type: "delete",
            },
        );
        expect(removed.deletedBudgetIds).toEqual([]);
        expect(draftChanged(removed)).toBe(false);
    });
    it("refuses mixed deletion containing linked sources", () => {
        const draft = fixture();
        draft.items.push({
            sourceKey: `liability:${testId("loan")}`,
            category: "Insurance",
            merchant: "",
            accountId: null,
            fundingSourceKey: null,
            priority: "flexible",
        });
        expect(
            applyBudgetBulkAction(
                draft,
                [`budget:${testId("first")}`, `liability:${testId("loan")}`],
                {
                    type: "delete",
                },
            ),
        ).toBe(draft);
    });
});

describe("bulk deletion command validation", () => {
    const command = {
        action: "items.save",
        requestId: "00000000-0000-4000-8000-000000000001",
        expectedRevision: "initial",
        items: [],
        categoryOrder: [],
        itemOrder: [],
        deletedBudgetIds: [testId("old")],
    };
    it("accepts explicit manual deletions without changing omission semantics", () => {
        expect(budgetItemsSaveSchema.safeParse(command).success).toBe(true);
        expect(
            budgetItemsSaveSchema.safeParse({
                ...command,
                deletedBudgetIds: undefined,
            }).success,
        ).toBe(true);
    });
    it("accepts optional draft column preferences and rejects invalid selections", () => {
        for (const visibleColumns of [[], ["monthly", "account"]])
            expect(
                budgetItemsSaveSchema.safeParse({ ...command, visibleColumns })
                    .success,
            ).toBe(true);
        for (const visibleColumns of [["monthly", "monthly"], ["unknown"]])
            expect(
                budgetItemsSaveSchema.safeParse({ ...command, visibleColumns })
                    .success,
            ).toBe(false);
    });
    it("rejects duplicates, linked keys and deleted items still in the saved order", () => {
        for (const patch of [
            { deletedBudgetIds: [testId("old"), testId("old")] },
            { deletedBudgetIds: [`liability:${testId("loan")}`] },
            { itemOrder: [`budget:${testId("old")}`] },
        ])
            expect(
                budgetItemsSaveSchema.safeParse({ ...command, ...patch })
                    .success,
            ).toBe(false);
    });
    it("rejects retained items funded by a deleted budget", () => {
        const item = fixture().items[1];
        expect(
            budgetItemsSaveSchema.safeParse({
                ...command,
                deletedBudgetIds: [testId("income")],
                items: [item],
                itemOrder: [item.sourceKey],
                categoryOrder: [item.category],
            }).success,
        ).toBe(false);
    });
});
