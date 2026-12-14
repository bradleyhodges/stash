import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import type { Budget } from "@repo/shared/wealth/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { BillsController } from "../../app/components/wealth/bills";
import { money } from "../wealth/format";

const SCHEDULES = [
    { currency: "AUD", income: 1000, expense: 100, nextDue: "2026-10-01" },
    { currency: "NZD", income: 2000, expense: 200, nextDue: "2026-10-02" },
    { currency: "USD", income: 3000, expense: 300, nextDue: "2026-10-03" },
];

// Annual expenses are due in full in October, unlike their monthly budget averages
const BUDGETS = SCHEDULES.flatMap((schedule, index) =>
    (["income", "expense"] as const).map<Budget>((direction, slot) => ({
        id: `budget_01M4QMYT73B7FANB0FQAXJ26${index}${slot}`,
        name: `${schedule.currency} ${direction}`,
        direction,
        amount: schedule[direction],
        currency: schedule.currency,
        frequency: direction === "income" ? "month" : "year",
        nextDue: schedule.nextDue,
    })),
);

let plan: AllocationPlan;

vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: () => ({ data: plan }),
}));
vi.mock("@/lib/income/client", () => ({
    useIncome: () => ({ data: { preferences: { startOfWeek: 0 } } }),
}));
vi.mock("@/lib/transactions/client", () => ({
    useSuggestions: () => ({ data: [] }),
}));
vi.mock("../../app/components/wealth/bills/suggestions", () => ({
    BillsSuggestions: () => null,
}));

// Keep the real monthly amounts table while avoiding canvas rendering in jsdom
vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-bar-chart",
    () => ({ EChartsBarChart: () => null }),
);

afterEach(() => {
    vi.useRealTimers();
});

it("explains why a repayment is missing even when another dated payment is visible", async () => {
    vi.setSystemTime(new Date(2026, 9, 14, 12));
    plan = allocateBudget(
        composeBudgetPlan(
            {
                budgets: [BUDGETS[0]],
                employments: [],
                rentals: [],
                liabilities: [
                    {
                        id: "liability_01M4QMYT73B7FANB0FQAXJ2610",
                        name: "Car loan",
                        type: "vehicle",
                        currency: "AUD",
                        startBalance: 5000,
                        currentBalance: 4000,
                        effectiveBalance: 4000,
                        interestRate: 5,
                        minimumPayment: 200,
                        nextPaymentDate: null,
                        frequency: "month",
                        balanceSource: "manual",
                        linkedAccountId: null,
                        bankObservedAt: null,
                        bankFreshness: null,
                    },
                ],
            },
            "2026-10-14",
        ),
        [],
        [],
        [],
        [],
    );

    const container = document.createElement("div");
    const root = createRoot(container);
    try {
        await act(async () =>
            root.render(
                <BillsController suggestionsHeading={<h2>Suggestions</h2>} />,
            ),
        );

        expect(container.querySelector('[role="grid"]')?.textContent).toContain(
            "AUD income",
        );
        expect(container.textContent).toContain(
            "1 payment schedule needs a date or amount",
        );
        expect(
            container.querySelector('a[href="/budget"]')?.textContent,
        ).toContain("Review missing details");
    } finally {
        await act(async () => root.unmount());
    }
});

it.each(SCHEDULES)(
    "totals dated $currency bills separately while retaining every currency in the calendar",
    async ({ currency, income, expense }) => {
        vi.setSystemTime(new Date(2026, 9, 14, 12));

        // Vary only the reporting currency across the same six scheduled payments
        plan = allocateBudget(
            composeBudgetPlan(
                {
                    budgets: BUDGETS,
                    employments: [],
                    rentals: [],
                    liabilities: [],
                },
                "2026-10-14",
                currency,
            ),
            [],
            [],
            [],
            [],
        );

        const container = document.createElement("div");
        document.body.append(container);
        const root = createRoot(container);

        try {
            await act(async () =>
                root.render(
                    <BillsController
                        suggestionsHeading={<h2>Suggestions</h2>}
                    />,
                ),
            );

            // Read the current month's income and outgoings in the reporting currency
            const table = container.querySelector<HTMLTableElement>(
                '[aria-label="Scheduled income and outgoings"] table',
            );
            if (!table) throw new Error("Missing monthly amounts table");

            expect(table.caption?.textContent).toContain(
                `Scheduled monthly amounts in ${currency}`,
            );

            const current = [...table.rows].find((row) =>
                row.cells[0].textContent.includes("This month"),
            );
            expect(current?.cells[0].textContent).toContain("Oct 2026");
            expect(current?.cells[1].textContent).toBe(money(income, currency));
            expect(current?.cells[2].textContent).toBe(
                money(expense, currency),
            );

            // Each payment should still appear in its original currency in the calendar
            const payments = [
                ...container.querySelectorAll(
                    '[role="grid"] button[aria-haspopup="dialog"]',
                ),
            ];
            expect(payments).toHaveLength(6);

            for (const bill of BUDGETS) {
                const payment = payments.find((node) =>
                    node.textContent.includes(bill.name),
                );
                expect(payment?.textContent).toContain(
                    money(bill.amount, bill.currency),
                );
            }
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
    },
);
