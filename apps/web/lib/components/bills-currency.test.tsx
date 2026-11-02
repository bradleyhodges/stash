import { createHash } from "node:crypto";

import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, it, vi } from "vitest";

import { BillsController } from "../../app/components/wealth/bills/controller";
import { money } from "../wealth/format";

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
vi.mock("../../app/components/wealth/bills/cashflow-chart", () => ({
    BillsCashflowChart: () => null,
}));
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));

it.each(["AUD", "NZD", "USD"])(
    "totals dated %s bills separately while retaining every currency in the calendar",
    async (currency) => {
        const now = new Date();
        const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
        plan = allocateBudget(
            composeBudgetPlan(
                {
                    budgets: ["AUD", "NZD", "USD"].flatMap((code, index) =>
                        (["income", "expense"] as const).map((direction) => ({
                            id: `0${createHash("sha256").update(`${code}-${direction}`).digest("hex").slice(0, 25).toUpperCase()}`,
                            name: `${code} ${direction}`,
                            direction,
                            amount:
                                (index + 1) *
                                (direction === "income" ? 1000 : 100),
                            currency: code,
                            frequency: "month",
                            nextDue: start,
                        })),
                    ),
                    employments: [],
                    rentals: [],
                    liabilities: [],
                },
                start,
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
            const metrics = container.querySelector("dl");
            expect(metrics?.textContent).toContain(
                money(plan.monthlyIncome, currency),
            );
            expect(metrics?.textContent).toContain(
                money(plan.monthlyExpenses, currency),
            );
            expect(metrics?.textContent).toContain(`· ${currency}`);
            expect(metrics?.textContent).toContain("Scheduled payments6");
            for (const code of ["AUD", "NZD", "USD"]) {
                expect(container.textContent).toContain(`${code} income`);
                expect(container.textContent).toContain(`${code} expense`);
            }
        } finally {
            await act(async () => root.unmount());
            container.remove();
        }
    },
);
