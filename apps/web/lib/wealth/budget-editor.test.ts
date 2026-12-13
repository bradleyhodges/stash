import { createHash } from "node:crypto";

import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { budgetEditorItemSchema } from "@repo/shared/budget/editor-schemas";
import { describe, expect, it } from "vitest";

import {
    budgetDraftGroups,
    changedBudgetItems,
    createBudgetDraft,
    draftChanged,
    moveDraftItem,
    previewBudgetDraft,
    rebaseBudgetDraft,
    reorderBudgetDraft,
    setDraftItem,
} from "./budget-editor";
import { budgetGroups, initialBudgetFilters } from "./budget-view";

const testId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

const plan = allocateBudget(
    composeBudgetPlan(
        {
            budgets: [
                {
                    id: testId("income"),
                    name: "Income",
                    direction: "income",
                    amount: 1000,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-10-01",
                },
                {
                    id: testId("bill"),
                    name: "Insurance",
                    direction: "expense",
                    amount: 1200,
                    currency: "AUD",
                    frequency: "year",
                    nextDue: "2027-01-01",
                },
            ],
            employments: [],
            rentals: [],
            liabilities: [],
        },
        "2026-10-12",
    ),
    [],
    [
        {
            id: testId("saving"),
            name: "Savings",
            preset: "custom",
            mode: "remainder",
            amount: 0,
            accountId: null,
            goalId: null,
            enabled: true,
        },
    ],
    [],
    [],
);

plan.categories = ["Groceries", "Insurance", "Pets"].map((name) => ({
    id: name,
    name,
    group: "Group",
    colour: null,
    icon: null,
}));

describe("budget edit session", () => {
    it("retains the saved cadence when an edit leaves the projected due date alone", () => {
        const [income, ...otherEntries] = plan.entries;
        if (!income.budget)
            throw new Error("Missing the income budget fixture");

        const draft = createBudgetDraft({
            ...plan,
            entries: [
                {
                    ...income,
                    budget: { ...income.budget, nextDue: "2026-11-01" },
                },
                ...otherEntries,
            ],
        });
        const item = draft.items[0];
        const renamed = setDraftItem(draft, {
            ...item,
            description: "Main income",
        });

        expect(changedBudgetItems(renamed)[0].budget?.nextDue).toBe(
            "2026-10-01",
        );
        expect(previewBudgetDraft(renamed).entries[0].budget?.nextDue).toBe(
            "2026-11-01",
        );
    });

    it.each(["AUD", "NZD", "USD"])(
        "keeps %s draft totals and remainder savings separate from other currencies",
        (currency) => {
            const mixed = allocateBudget(
                composeBudgetPlan(
                    {
                        budgets: ["AUD", "NZD", "USD"].flatMap((code) => [
                            {
                                id: testId(`${code}-income`),
                                name: `${code} income`,
                                direction: "income",
                                amount: 1000,
                                currency: code,
                                frequency: "month",
                                nextDue: "2026-10-01",
                            },
                            {
                                id: testId(`${code}-expense`),
                                name: `${code} cost`,
                                direction: "expense",
                                amount: 100,
                                currency: code,
                                frequency: "month",
                                nextDue: "2026-10-01",
                            },
                        ]),
                        employments: [],
                        rentals: [],
                        liabilities: [],
                    },
                    "2026-10-12",
                    currency,
                ),
                [],
                ["AUD", "NZD", "USD"].map((code) => ({
                    id: testId(`${code}-savings`),
                    name: `${code} savings`,
                    currency: code,
                    preset: "custom",
                    mode: "remainder",
                    amount: 0,
                    accountId: null,
                    goalId: null,
                    enabled: true,
                })),
                [],
                [],
            );
            const draft = createBudgetDraft(mixed);
            const expense = draft.items.find(
                (item) => item.budget?.name === `${currency} cost`,
            );
            if (!expense?.budget)
                throw new Error("Missing selected-currency expense");
            const changed = setDraftItem(draft, {
                ...expense,
                budget: { ...expense.budget, amount: 250 },
            });
            const preview = previewBudgetDraft(changed);
            expect(preview).toMatchObject({
                currency,
                monthlyIncome: 1000,
                monthlyExpenses: 250,
                monthlySavings: 750,
                monthlyUnallocated: 0,
                incomplete: false,
            });
            expect(preview.allocations).toHaveLength(1);
            expect(preview.allocations[0]).toMatchObject({
                currency,
                monthlyAmount: 750,
            });
            expect(
                preview.entries.filter((entry) => entry.currency !== currency),
            ).toHaveLength(4);
            expect(mixed.monthlyExpenses).toBe(100);
        },
    );
    it("keeps calendar and reminder changes in the draft without changing allocations", () => {
        const draft = createBudgetDraft(plan);
        const item = draft.items[0];
        expect(item).toMatchObject({
            showInBillsCalendar: true,
            notifyUpcomingPayments: false,
        });
        const changed = setDraftItem(draft, {
            ...item,
            showInBillsCalendar: false,
            notifyUpcomingPayments: true,
        });
        expect(changedBudgetItems(changed)).toEqual([
            expect.objectContaining({
                showInBillsCalendar: false,
                notifyUpcomingPayments: true,
            }),
        ]);
        const before = previewBudgetDraft(draft);
        const after = previewBudgetDraft(changed);
        expect(after).toMatchObject({
            monthlyIncome: before.monthlyIncome,
            monthlyExpenses: before.monthlyExpenses,
            monthlySavings: before.monthlySavings,
            monthlyUnallocated: before.monthlyUnallocated,
        });
        expect(
            after.entries.find((entry) => entry.id === item.sourceKey),
        ).toMatchObject({
            showInBillsCalendar: false,
            notifyUpcomingPayments: true,
        });
    });
    it("rebases only successful edits after a partial save and keeps rejected work dirty", () => {
        let draft = createBudgetDraft(plan);
        const [income, bill] = draft.items;
        draft = setDraftItem(draft, { ...income, merchant: "Employer" });
        draft = setDraftItem(draft, {
            ...bill,
            merchant: "Insurer",
            description: "Cover renewal",
            tags: ["home"],
        });
        const next = rebaseBudgetDraft(draft, {
            success: true,
            revision: "partial-revision",
            savedSourceKeys: [income.sourceKey],
            savedRuleIds: [],
            deletedBudgetIds: [],
            failures: [
                {
                    kind: "item",
                    sourceKey: bill.sourceKey,
                    error: "Account unavailable",
                },
            ],
        });
        expect(next.base.editor?.revision).toBe("partial-revision");
        expect(
            next.base.entries.find((entry) => entry.id === income.sourceKey)
                ?.merchant,
        ).toBe("Employer");
        expect(
            next.base.entries.find((entry) => entry.id === bill.sourceKey)
                ?.merchant,
        ).toBe(bill.merchant);
        expect(
            next.items.find((item) => item.sourceKey === bill.sourceKey),
        ).toMatchObject({
            merchant: "Insurer",
            description: "Cover renewal",
            tags: ["home"],
        });
        expect(draftChanged(next)).toBe(true);
        expect(changedBudgetItems(next).map((item) => item.sourceKey)).toEqual([
            bill.sourceKey,
        ]);
        expect(draftChanged(createBudgetDraft(next.base))).toBe(false);
    });

    it("keeps reordered income together across source categories after reload", () => {
        const [income, expense] = plan.entries;
        const current = {
            ...plan,
            entries: [
                { ...income, category: "Salary" },
                {
                    ...income,
                    id: `rental:${testId("rent")}`,
                    budget: undefined,
                    source: "rental" as const,
                    category: "Rental income",
                },
                expense,
            ],
        };
        const draft = createBudgetDraft(current);
        const groups = budgetDraftGroups(draft);
        const next = reorderBudgetDraft(draft, {
            ...groups,
            income: [`rental:${testId("rent")}`, income.id],
        });
        expect(next.items.map((item) => item.category)).toEqual(
            draft.items.map((item) => item.category),
        );
        expect(draftChanged(next)).toBe(true);
        expect(draftChanged(reorderBudgetDraft(next, groups))).toBe(false);
        const reloaded = createBudgetDraft({
            ...current,
            editor: {
                revision: "saved",
                itemOrder: next.itemOrder,
                categoryOrder: next.categoryOrder,
                visibleColumns: next.visibleColumns,
                showCategoryTotals: false,
                showCents: true,
                paydaySource: "all:fortnight",
            },
        });
        expect(budgetDraftGroups(reloaded).income).toEqual([
            `rental:${testId("rent")}`,
            income.id,
        ]);
        expect(draftChanged(reloaded)).toBe(false);
        expect(
            reorderBudgetDraft(draft, {
                ...groups,
                income: [],
                "category:Uncategorised": [
                    income.id,
                    `rental:${testId("rent")}`,
                    expense.id,
                ],
            }),
        ).toBe(draft);
        expect(
            reorderBudgetDraft(draft, {
                ...groups,
                income: [...groups.income, expense.id],
                "category:Uncategorised": [],
            }),
        ).toBe(draft);
    });
    it("initializes only catalogue and occupied categories, preserving saved order and the clean draft", () => {
        const current = {
            ...plan,
            editor: {
                revision: "initial",
                visibleColumns: [] as [],
                showCategoryTotals: false,
                showCents: true,
                paydaySource: "all:fortnight",
                itemOrder: [],
                categoryOrder: ["Home & utilities", "Pets"],
            },
        };
        const draft = createBudgetDraft(current);
        expect(draft.categoryOrder).toEqual([
            "Pets",
            "Groceries",
            "Insurance",
            "Uncategorised",
        ]);
        expect(draftChanged(draft)).toBe(false);
        expect(previewBudgetDraft(draft).categories).toEqual(plan.categories);
    });
    it("keeps navigation metadata out of editable budget commands", () => {
        const linked = {
            ...plan,
            entries: plan.entries.map((entry) => ({
                ...entry,
                budget: entry.budget
                    ? { ...entry.budget, href: `/budget/${entry.budget.id}` }
                    : undefined,
            })),
        };
        const draft = createBudgetDraft(linked);
        for (const item of draft.items)
            expect(budgetEditorItemSchema.safeParse(item).success).toBe(true);
    });
    it("recalculates annual bills and remaining savings before a save", () => {
        const draft = createBudgetDraft(plan);
        const bill = draft.items.find(
            (item) => item.sourceKey === `budget:${testId("bill")}`,
        );
        if (!bill?.budget) throw new Error("Missing bill fixture");
        const edited = setDraftItem(draft, {
            ...bill,
            budget: { ...bill.budget, amount: 2400 },
        });
        const preview = previewBudgetDraft(edited);
        expect(preview.monthlyExpenses).toBe(200);
        expect(preview.annualExpenses).toBe(2400);
        expect(preview.monthlySavings).toBe(800);
        expect(plan.monthlyExpenses).toBe(100);
        expect(draftChanged(edited)).toBe(true);
        expect(draftChanged(setDraftItem(edited, bill))).toBe(false);
    });
    it("can move into an empty category, preserves other items, and detects a reverted move", () => {
        const draft = createBudgetDraft(plan);
        const moved = moveDraftItem(
            draft,
            `budget:${testId("bill")}`,
            "Insurance",
            0,
        );
        expect(
            moved.items.find(
                (item) => item.sourceKey === `budget:${testId("bill")}`,
            )?.category,
        ).toBe("Insurance");
        expect(new Set(moved.itemOrder).size).toBe(2);
        expect(draftChanged(moved)).toBe(true);
        const originalCategory = draft.items.find(
            (item) => item.sourceKey === `budget:${testId("bill")}`,
        )?.category;
        if (!originalCategory) throw new Error("Missing bill fixture");
        expect(
            draftChanged(
                moveDraftItem(
                    moved,
                    `budget:${testId("bill")}`,
                    originalCategory,
                    1,
                ),
            ),
        ).toBe(false);
    });
    it("includes new items in the preview without claiming that they are saved", () => {
        const draft = createBudgetDraft(plan);
        const next = setDraftItem(draft, {
            sourceKey: `budget:${testId("new")}`,
            category: "Groceries",
            merchant: "",
            accountId: null,
            fundingSourceKey: null,
            priority: "essential",
            budget: {
                id: testId("new"),
                name: "Groceries",
                direction: "expense",
                amount: 60,
                currency: "AUD",
                frequency: "week",
                nextDue: "2026-10-12",
            },
        });
        expect(previewBudgetDraft(next).monthlyExpenses).toBe(360);
        expect(next.itemOrder).toContain(`budget:${testId("new")}`);
        expect(draftChanged(next)).toBe(true);
    });
    it("canonicalizes interleaved category order without making a fresh draft dirty", () => {
        const [first, second] = plan.entries;
        const interleaved = {
            ...plan,
            entries: [
                { ...first, category: "Groceries" },
                { ...second, category: "Insurance" },
                {
                    ...second,
                    id: `budget:${testId("third")}`,
                    category: "Groceries",
                },
            ],
        };
        const draft = createBudgetDraft(interleaved);
        expect(draft.itemOrder).toEqual([
            first.id,
            `budget:${testId("third")}`,
            second.id,
        ]);
        expect(draftChanged(draft)).toBe(false);
        expect(
            draftChanged(moveDraftItem(draft, first.id, "Groceries", 0)),
        ).toBe(false);
    });
    it("combines filters and sorting in view mode and restores populated categories in edit mode", () => {
        const draft = createBudgetDraft(plan);
        const filters = {
            ...initialBudgetFilters,
            search: "Insurance",
            cadence: "year",
            account: "unassigned",
            priority: "flexible",
        };
        const groups = budgetGroups(
            plan,
            draft.categoryOrder,
            draft.itemOrder,
            filters,
            { column: "monthly", direction: "desc" },
            false,
        );
        expect(
            groups.flatMap((group) => group.entries).map((entry) => entry.id),
        ).toEqual([`budget:${testId("bill")}`]);
        const edit = budgetGroups(
            plan,
            draft.categoryOrder,
            draft.itemOrder,
            filters,
            { column: "monthly", direction: "desc" },
            true,
        );
        expect(edit.flatMap((group) => group.entries)).toHaveLength(2);
        expect(edit.some((group) => group.category === "Pets")).toBe(false);
    });
});
