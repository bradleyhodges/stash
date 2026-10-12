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

function fixture() {
    const plan = allocateBudget(
        composeBudgetPlan(
            {
                budgets: ["income", "first", "second", "third"].map((id) => ({
                    id,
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
        id: name,
        name,
        group: "Group",
        colour: null,
        icon: null,
    }));
    const draft = createBudgetDraft(plan);
    draft.items = draft.items.map((item) => ({
        ...item,
        category: item.sourceKey === "budget:third" ? "Insurance" : "Groceries",
        fundingSourceKey:
            item.sourceKey === "budget:income" ? null : "budget:income",
    }));
    draft.itemOrder = [
        "budget:income",
        "budget:first",
        "budget:second",
        "budget:third",
    ];
    return draft;
}

describe("bulk budget draft actions", () => {
    it("moves selected rows together to the end of a category without losing their order", () => {
        const draft = fixture();
        const moved = applyBudgetBulkAction(
            draft,
            ["budget:second", "budget:first"],
            { type: "category", category: "Insurance" },
        );
        expect(
            moved.items
                .filter((item) => item.category === "Insurance")
                .map((item) => item.sourceKey),
        ).toEqual(["budget:first", "budget:second", "budget:third"]);
        expect(moved.itemOrder).toEqual([
            "budget:income",
            "budget:third",
            "budget:first",
            "budget:second",
        ]);
        expect(
            applyBudgetBulkAction(moved, ["budget:first"], {
                type: "category",
                category: "Insurance",
            }),
        ).toBe(moved);
        expect(
            applyBudgetBulkAction(draft, ["budget:first"], {
                type: "category",
                category: "Missing",
            }),
        ).toBe(draft);
    });
    it("changes only selected priorities and never mutates the original", () => {
        const draft = fixture();
        const changed = applyBudgetBulkAction(
            draft,
            ["budget:first", "budget:second"],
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
                id: "00000000-0000-4000-8000-000000000002",
                sourceKey: "budget:first",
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
            ["budget:income", "budget:first"],
            { type: "delete" },
        );
        expect(removed.deletedBudgetIds).toEqual(["income", "first"]);
        expect(removed.itemOrder).toEqual(["budget:second", "budget:third"]);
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
            sourceKey: "budget:new",
            budget: { ...budget, id: "new" },
        });
        const removed = applyBudgetBulkAction(created, ["budget:new"], {
            type: "delete",
        });
        expect(removed.deletedBudgetIds).toEqual([]);
        expect(draftChanged(removed)).toBe(false);
    });
    it("refuses mixed deletion containing linked sources", () => {
        const draft = fixture();
        draft.items.push({
            sourceKey: "liability:loan",
            category: "Insurance",
            merchant: "",
            accountId: null,
            fundingSourceKey: null,
            priority: "flexible",
        });
        expect(
            applyBudgetBulkAction(draft, ["budget:first", "liability:loan"], {
                type: "delete",
            }),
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
        deletedBudgetIds: ["old"],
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
            { deletedBudgetIds: ["old", "old"] },
            { deletedBudgetIds: ["liability:loan"] },
            { itemOrder: ["budget:old"] },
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
                deletedBudgetIds: ["income"],
                items: [item],
                itemOrder: [item.sourceKey],
                categoryOrder: [item.category],
            }).success,
        ).toBe(false);
    });
});
