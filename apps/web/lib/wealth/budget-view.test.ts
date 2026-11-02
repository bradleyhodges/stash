import { createHash } from "node:crypto";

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

const testId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

const plan = allocateBudget(
    composeBudgetPlan(
        {
            budgets: [
                {
                    id: testId("annual"),
                    name: "Annual",
                    direction: "expense",
                    amount: 1200,
                    currency: "AUD",
                    frequency: "year",
                    nextDue: "2026-10-12",
                },
                {
                    id: testId("weekly"),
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
        expect(sorted("amount")).toEqual([
            `budget:${testId("annual")}`,
            `budget:${testId("weekly")}`,
        ]);
        expect(sorted("percent")).toEqual([
            `budget:${testId("weekly")}`,
            `budget:${testId("annual")}`,
        ]);
    });
});

describe("budget income grouping", () => {
    const current: AllocationPlan = {
        ...plan,
        entries: [
            { ...plan.entries[0], category: "Bills" },
            { ...plan.entries[1], category: "Salary" },
            {
                ...plan.entries[0],
                id: `employment:${testId("salary")}`,
                category: "Salary",
                direction: "income",
                source: "employment",
            },
            {
                ...plan.entries[1],
                id: `rental:${testId("rent")}`,
                category: "Rental income",
                direction: "income",
                source: "rental",
            },
        ],
    };
    it("pins income above ordered expenses without changing source categories", () => {
        for (const editing of [false, true]) {
            const groups = budgetGroups(
                current,
                ["Bills", "Salary", "Rental income"],
                [`rental:${testId("rent")}`, `employment:${testId("salary")}`],
                initialBudgetFilters,
                null,
                editing,
            );
            expect(groups[0].category).toBe("Income");
            expect(groups[0].entries.map((entry) => entry.id)).toEqual([
                `rental:${testId("rent")}`,
                `employment:${testId("salary")}`,
            ]);
            expect(groups[0].entries.map((entry) => entry.category)).toEqual([
                "Rental income",
                "Salary",
            ]);
            expect(
                groups
                    .find((group) => group.category === "Salary")
                    ?.entries.map((entry) => entry.id),
            ).toEqual([`budget:${testId("weekly")}`]);
            expect(
                groups.some((group) => group.category === "Rental income"),
            ).toBe(false);
        }
    });
    it("filters all income together and keeps it first when sorting amounts", () => {
        const income = budgetGroups(
            current,
            [],
            [],
            { ...initialBudgetFilters, category: "income" },
            { column: "amount", direction: "asc" },
            false,
        );
        expect(income.map((group) => group.category)).toEqual(["Income"]);
        expect(income[0].entries.map((entry) => entry.id)).toEqual([
            `rental:${testId("rent")}`,
            `employment:${testId("salary")}`,
        ]);
        expect(
            budgetGroups(
                current,
                [],
                [],
                initialBudgetFilters,
                { column: "amount", direction: "desc" },
                false,
            )[0].category,
        ).toBe("Income");
    });
});

describe("budget category visibility", () => {
    const current: AllocationPlan = {
        ...plan,
        categories: ["Bills", "Pets"].map((name) => ({
            id: testId(name),
            name,
            group: "Expenses",
            colour: null,
            icon: null,
        })),
        entries: [{ ...plan.entries[0], category: "Bills" }],
    };

    it("shows populated groups only when entering edit mode", () => {
        expect(
            budgetGroups(
                current,
                ["Pets", "Bills"],
                [],
                initialBudgetFilters,
                null,
                true,
            ).map((group) => group.category),
        ).toEqual(["Bills"]);
    });

    it("retains emptied groups from this visit, including categories outside the catalogue", () => {
        const empty = { ...current, entries: [] };
        const retained = new Set([
            "income",
            "category:Bills",
            "category:Legacy",
        ]);
        expect(
            budgetGroups(
                empty,
                ["Pets", "Legacy", "Bills"],
                [],
                initialBudgetFilters,
                null,
                true,
                retained,
            ).map((group) => [group.category, group.entries.length]),
        ).toEqual([
            ["Income", 0],
            ["Legacy", 0],
            ["Bills", 0],
        ]);
        expect(
            budgetGroups(
                empty,
                [],
                [],
                initialBudgetFilters,
                null,
                false,
                retained,
            ),
        ).toEqual([]);
        expect(
            budgetGroups(empty, [], [], initialBudgetFilters, null, true),
        ).toEqual([]);
    });

    it("ignores filters in edit mode without exposing unrelated empty groups", () => {
        const filters = {
            ...initialBudgetFilters,
            search: "No match",
            category: "category:Pets",
        };
        expect(
            budgetGroups(current, [], [], filters, null, true).map(
                (group) => group.category,
            ),
        ).toEqual(["Bills"]);
    });
});
