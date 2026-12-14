import { allocateBudget } from "@repo/database/budget/allocations";
import { defaultBudgetCategory } from "@repo/database/budget/categories";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { describe, expect, it } from "vitest";

import { budgetSummary } from "./budget-summary";

function plan() {
    return allocateBudget(
        composeBudgetPlan(
            {
                budgets: [
                    {
                        id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                        name: "Salary",
                        direction: "income",
                        amount: 1000,
                        currency: "AUD",
                        frequency: "month",
                        nextDue: "2026-10-01",
                    },
                    {
                        id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                        name: "Electricity",
                        direction: "expense",
                        amount: 100,
                        currency: "AUD",
                        frequency: "month",
                        nextDue: "2026-10-01",
                    },
                ],
                employments: [],
                rentals: [],
                liabilities: [],
            },
            "2026-10-13",
        ),
        [],
        [],
        [],
        [],
    );
}

describe("budget summary", () => {
    it("includes savings in the budgeted total and uses the final unallocated amount", () => {
        const value = {
            ...plan(),
            monthlySavings: 200,
            monthlyUnallocated: 700,
        };
        expect(budgetSummary(value)).toMatchObject({
            allocated: 300,
            unallocated: 700,
            incomeShare: 30,
        });
        expect(
            budgetSummary(value).rows.map((row) => [
                row.name,
                row.value,
                row.share,
            ]),
        ).toEqual([
            ["Unallocated", 700, 70],
            ["Savings allocations", 200, 20],
            ["Uncategorised", 100, 10],
        ]);
    });
    it("excludes income, future costs and other currencies from category slices", () => {
        const value = plan();
        const expense = value.entries.find(
            (entry) => entry.direction === "expense",
        );
        if (!expense) throw new Error("Missing expense");
        value.entries.push(
            { ...expense, id: "future", active: false, monthlyAmount: 200 },
            { ...expense, id: "foreign", currency: "USD", monthlyAmount: 300 },
        );
        expect(
            budgetSummary(value).rows.find(
                (row) => row.name === expense.category,
            )?.value,
        ).toBe(100);
    });
    it("preserves unknown balances and never creates negative pie slices or infinite percentages", () => {
        const value = plan();
        expect(
            budgetSummary({ ...value, monthlyUnallocated: null }).unallocated,
        ).toBeNull();
        const summary = budgetSummary({
            ...value,
            monthlyIncome: 0,
            monthlyUnallocated: -100,
        });
        expect(summary.incomeShare).toBeNull();
        expect(summary.rows).toHaveLength(1);
        expect(summary.rows[0]).toMatchObject({ value: 100, share: 100 });
    });
});

describe("linked budget categories", () => {
    it("follows renamed presets and never recreates a deleted choice", () => {
        const category = {
            id: "category",
            preset: "debt-payments",
            name: "Repayments",
            group: "Housing",
            icon: null,
            colour: null,
        };
        expect(defaultBudgetCategory("liability", [category])).toBe(
            "Repayments",
        );
        expect(defaultBudgetCategory("liability", [])).toBe("Uncategorised");
        expect(defaultBudgetCategory("rental", [category])).toBe(
            "Uncategorised",
        );
    });
});
