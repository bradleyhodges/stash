import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { describe, expect, it } from "vitest";
import { spendingByCategory } from "../../app/components/wealth/budget/overview/spending/categories";

const BUDGET_ITEMS = [
    { name: "Restaurants", category: "Dining out", amount: 180 },
    { name: "Pet food", category: "Pets", amount: 50 },
    { name: "Vet", category: "pets", amount: 25 },
    { name: "Foreign bill", category: "Bills", amount: 100, currency: "USD" },
    {
        name: "Salary",
        category: "Income",
        amount: 2500,
        direction: "income" as const,
    },
].map((item, index) => ({
    id: String(index + 1).padStart(26, "0"),
    currency: "AUD",
    direction: "expense" as "expense" | "income",
    frequency: "month" as const,
    nextDue: "2026-12-01",
    ...item,
}));

const PLAN = allocateBudget(
    composeBudgetPlan(
        {
            budgets: BUDGET_ITEMS,
            employments: [],
            rentals: [],
            liabilities: [],
        },
        "2026-12-08",
    ),
    BUDGET_ITEMS.map((item) => ({
        sourceKey: `budget:${item.id}`,
        category: item.category,
        merchant: "",
        accountId: null,
        fundingSourceKey: null,
    })),
    [],
    [],
    [],
);

const CATEGORIES = [
    { name: "dining out", amount: 200.5, count: 3 },
    { name: "DINING OUT", amount: 4, count: 1 },
    { name: "Uncategorised", amount: 29.9, count: 1 },
];

describe("spending by category", () => {
    it("joins the budget and posted expenses without losing categories that only appear in one source", () => {
        const rows = spendingByCategory(PLAN, {
            currency: "AUD",
            categories: CATEGORIES,
        });

        expect(rows).toHaveLength(3);
        expect(rows[0]).toMatchObject({
            name: "Dining out",
            budget: 180,
            spent: 204.5,
            remaining: -24.5,
        });
        expect(rows[0].used).toBeCloseTo(113.61, 2);
        expect(rows[1]).toEqual({
            name: "Pets",
            budget: 75,
            spent: 0,
            used: 0,
            remaining: 75,
        });
        expect(rows[2]).toEqual({
            name: "Uncategorised",
            budget: 0,
            spent: 29.9,
            used: null,
            remaining: -29.9,
        });
    });

    it("keeps actuals unavailable until a report in the plan currency is present", () => {
        const rows = spendingByCategory(PLAN, {
            currency: "USD",
            categories: CATEGORIES,
        });

        expect(rows).toEqual(spendingByCategory(PLAN));
        expect(rows[0]).toEqual({
            name: "Dining out",
            budget: 180,
            spent: null,
            used: null,
            remaining: null,
        });
    });
});
