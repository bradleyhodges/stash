import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { BudgetView } from "../../app/components/wealth/budget-view";
import { GoalProgressCard } from "../../app/components/wealth/goal-progress-card";
import { GoalsView } from "../../app/components/wealth/goals-view";
import type { Budget, Goal } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const budgetItems: Budget[] = [
    {
        id: "rent",
        name: "Rent",
        direction: "expense",
        currency: "AUD",
        amount: 1200,
        frequency: "month",
        nextDue: "2026-10-01",
    },
    {
        id: "insurance",
        name: "Insurance",
        direction: "expense",
        currency: "AUD",
        amount: 120,
        frequency: "year",
        nextDue: "2026-11-01",
    },
    {
        id: "salary",
        name: "Salary",
        direction: "income",
        currency: "AUD",
        amount: 4000,
        frequency: "month",
        nextDue: "2026-10-01",
    },
];
const goal: Goal = {
    id: "1",
    name: "Emergency fund",
    currency: "AUD",
    targetAmount: 1000,
    savedAmount: 400,
    targetDate: null,
};
vi.mock("@/lib/wealth/client", () => ({
    useWealth: () => ({
        data: {
            budgets: budgetItems,
            goals: [goal],
            pagination: {
                budgets: { page: 1, total: 3, limit: 50, hasMore: false },
                goals: { page: 1, total: 1, limit: 50, hasMore: false },
            },
        },
    }),
    useWealthCommand: () => vi.fn(),
}));
let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
async function search(name: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!input) throw new Error("Search field missing");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
function button(text: string) {
    const found = Array.from(container.querySelectorAll("button")).find(
        (node) => node.textContent === text,
    );
    if (!found) throw new Error(`Missing button ${text}`);
    return found;
}
describe("wealth insight interactions", () => {
    it("filters budget details without changing the monthly plan totals and can recover from no matches", async () => {
        await act(async () => root.render(<BudgetView />));
        expect(
            container.querySelectorAll('[data-slot="collapsible"]'),
        ).toHaveLength(2);
        expect(container.textContent).toContain("$2,790.00");
        await search("budgetSearch", "insurance");
        expect(
            container.querySelectorAll('[data-slot="collapsible"]'),
        ).toHaveLength(1);
        expect(
            container.querySelector('[data-slot="collapsible"]')?.textContent,
        ).toContain("Yearly");
        expect(container.textContent).toContain("$2,790.00");
        await search("budgetSearch", "no match");
        expect(container.textContent).toContain("No matching budget items");
        await act(async () => button("Clear filters").click());
        expect(
            container.querySelectorAll('[data-slot="collapsible"]'),
        ).toHaveLength(2);
        const income =
            container.querySelector<HTMLButtonElement>(
                '[role="tab"][data-state="inactive"]',
            ) ??
            Array.from(
                container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
            ).find((node) => node.textContent === "Income");
        if (!income) throw new Error("Income tab missing");
        await act(async () => income.click());
        const panel = container.querySelector('[role="tabpanel"]');
        expect(panel?.textContent).toContain("Salary");
        expect(panel?.textContent).not.toContain("Insurance");
        expect(panel?.getAttribute("aria-labelledby")).toBe(income.id);
    });
    it("shows no-match feedback for goals and restores the existing progress card", async () => {
        await act(async () => root.render(<GoalsView />));
        expect(
            container
                .querySelector('[role="progressbar"]')
                ?.getAttribute("aria-valuenow"),
        ).toBe("40");
        await search("goalSearch", "holiday");
        expect(container.textContent).toContain("No goals match these filters");
        await act(async () => button("Clear filters").click());
        expect(container.querySelector("article")?.textContent).toContain(
            "Emergency fund",
        );
    });
    it("announces capped completion without negative remaining savings or forecast claims", async () => {
        await act(async () =>
            root.render(
                <GoalProgressCard
                    goal={{
                        ...goal,
                        savedAmount: 1250,
                        targetDate: "2026-01-01",
                    }}
                    asOf="2026-10-09"
                />,
            ),
        );
        expect(container.textContent).toContain("Target reached");
        expect(container.textContent).toContain("Your target is covered");
        expect(container.textContent).not.toContain("Past target date");
        expect(
            container
                .querySelector('[role="progressbar"]')
                ?.getAttribute("aria-valuenow"),
        ).toBe("100");
    });
});
