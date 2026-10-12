import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { DEFAULT_BUDGET_COLUMNS } from "@repo/database/budget/editor-types";
import { describe, expect, it } from "vitest";
import {
    budgetExpenseShare,
    budgetGroups,
    initialBudgetFilters,
} from "./budget-view";

const plan = allocateBudget(
    composeBudgetPlan(
        {
            budgets: [
                {
                    id: "annual",
                    name: "Annual",
                    direction: "expense",
                    amount: 1200,
                    currency: "AUD",
                    frequency: "year",
                    nextDue: "2026-10-12",
                },
                {
                    id: "weekly",
                    name: "Weekly",
                    direction: "expense",
                    amount: 50,
                    currency: "AUD",
                    frequency: "week",
                    nextDue: "2026-10-12",
                },
            ],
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

describe("budget amount columns", () => {
    it("defaults to the payment amount and spending share without converted amounts", () => {
        expect(DEFAULT_BUDGET_COLUMNS).toEqual([
            "merchant",
            "amount",
            "cadence",
            "percent",
            "account",
            "priority",
            "status",
        ]);
    });
    it("compares monthly equivalents against the entire budget even when filtered", () => {
        const annual = plan.entries[0];
        expect(budgetExpenseShare(annual, plan)).toBeCloseTo(31.58, 2);
        const filtered = budgetGroups(
            plan,
            [],
            [],
            { ...initialBudgetFilters, search: "Annual" },
            null,
            false,
        );
        expect(budgetExpenseShare(filtered[0].entries[0], plan)).toBeCloseTo(
            31.58,
            2,
        );
    });
    it("does not assign spending shares to income, inactive or foreign-currency rows", () => {
        const entry = plan.entries[0];
        for (const override of [
            { direction: "income" as const },
            { active: false },
            { currency: "USD" },
            { monthlyAmount: null },
        ])
            expect(
                budgetExpenseShare({ ...entry, ...override }, plan),
            ).toBeNull();
        expect(
            budgetExpenseShare(entry, { ...plan, monthlyExpenses: 0 }),
        ).toBeNull();
    });
    it("sorts payment amounts independently from spending percentages", () => {
        const sorted = (
            column: "amount" | "percent",
            current: AllocationPlan = plan,
        ) =>
            budgetGroups(
                current,
                [],
                [],
                initialBudgetFilters,
                { column, direction: "desc" },
                false,
            ).flatMap((group) => group.entries.map((entry) => entry.id));
        expect(sorted("amount")).toEqual(["budget:annual", "budget:weekly"]);
        expect(sorted("percent")).toEqual(["budget:weekly", "budget:annual"]);
    });
});
