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
    (["income", "expense"] as const).map(
        (direction, slot): Budget => ({
            id: `budget_01M4QMYT73B7FANB0FQAXJ26${index}${slot}`,
            name: `${schedule.currency} ${direction}`,
            direction,
            amount: schedule[direction],
            currency: schedule.currency,
            frequency: direction === "income" ? "month" : "year",
            nextDue: schedule.nextDue,
        }),
    ),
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
