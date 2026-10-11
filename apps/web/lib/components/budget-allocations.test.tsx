import type { SavingsAllocation } from "@repo/database/budget/allocation-types";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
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
import { AllocationDialog } from "../../app/components/wealth/budget/allocation-dialog";
import { BudgetSavings } from "../../app/components/wealth/budget/allocation-list";
import { BudgetAssignmentDialog } from "../../app/components/wealth/budget/assignment-dialog";
import { BudgetPayday } from "../../app/components/wealth/budget/payday";
import { GoalFunding } from "../../app/components/wealth/goals/funding";

const save = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlanCommand: () => save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const goal = {
    id: "goal",
    name: "Buffer",
    currency: "AUD",
    targetAmount: 1000,
    savedAmount: 200,
    targetDate: null,
};
const allocation: SavingsAllocation = {
    id: "saving",
    name: "Emergency fund",
    preset: "emergency_fund",
    mode: "fixed",
    amount: 250,
    accountId: "savings",
    goalId: "goal",
    enabled: true,
};
const base = composeBudgetPlan(
    {
        budgets: [
            {
                id: "pay",
                name: "Salary",
                currency: "AUD",
                direction: "income",
                amount: 4000,
                frequency: "month",
                nextDue: "2026-10-01",
            },
            {
                id: "bill",
                name: "Utilities",
                currency: "AUD",
                direction: "expense",
                amount: 500,
                frequency: "month",
                nextDue: "2026-10-01",
            },
        ],
        employments: [],
        rentals: [],
        liabilities: [],
    },
    "2026-10-09",
);
const plan = allocateBudget(
    base,
    [
        {
            sourceKey: "budget:pay",
            category: "Salary",
            merchant: "",
            accountId: "pay",
            fundingSourceKey: null,
        },
        {
            sourceKey: "budget:bill",
            category: "Utilities",
            merchant: "Electric Co",
            accountId: "pay",
            fundingSourceKey: null,
        },
    ],
    [allocation],
    [
        {
            id: "pay",
            name: "Daily account",
            currency: "AUD",
            institution: "Bank",
            type: "TRANSACTION",
        },
        {
            id: "savings",
            name: "Savings account",
            currency: "AUD",
            institution: "Bank",
            type: "SAVINGS",
        },
    ],
    [goal],
);
let root: Root, container: HTMLDivElement;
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
    save.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function button(text: string) {
    const node = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
        (b) => b.textContent === text || b.getAttribute("aria-label") === text,
    );
    if (!node) throw new Error(`Missing ${text}`);
    return node;
}
async function click(text: string) {
    await act(async () => button(text).click());
}
async function submit() {
    const form = document.querySelector<HTMLFormElement>(
        '[role="dialog"] form',
    );
    if (!form) throw new Error("No form");
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}

describe("budget allocation workflow", () => {
    it("opens a remainder preset with a readable name and submits it once with a stable identity", async () => {
        await act(async () =>
            root.render(
                <BudgetSavings
                    plan={{ ...plan, allocations: [] }}
                    heading={<h2>Give your savings a job</h2>}
                />,
            ),
        );
        await click("Cash savings");
        expect(document.querySelector<HTMLSelectElement>("select")).toBeNull();
        expect(
            document.querySelector<HTMLInputElement>('[name="name"]')?.value,
        ).toBe("Cash savings");
        await submit();
        expect(save).toHaveBeenCalledOnce();
        const command = save.mock.calls[0][0];
        expect(command.allocation).toMatchObject({
            name: "Cash savings",
            preset: "cash_savings",
            mode: "remainder",
            amount: 0,
            accountId: null,
            goalId: null,
            enabled: true,
        });
        expect(command.allocation.id).toBe(command.requestId);
    });
    it("retains the chosen account and text goal identity when editing a masked amount", async () => {
        await act(async () =>
            root.render(
                <AllocationDialog plan={plan} allocation={allocation} />,
            ),
        );
        await click("Edit Emergency fund allocation");
        const amount =
            document.querySelector<HTMLInputElement>('[name="amount"]');
        if (!amount) throw new Error("Missing amount");
        await act(async () => {
            amount.value = "1,250.50";
            amount.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await submit();
        expect(save.mock.calls[0][0].allocation).toMatchObject({
            id: "saving",
            amount: 1250.5,
            accountId: "savings",
            goalId: "goal",
        });
    });
    it("saves source categories, payees and account assignments without changing the source amount", async () => {
        await act(async () =>
            root.render(
                <BudgetAssignmentDialog plan={plan} entry={plan.entries[1]} />,
            ),
        );
        await click("Category and account for Utilities");
        await submit();
        expect(save.mock.calls[0][0]).toMatchObject({
            action: "assignment.save",
            assignment: {
                sourceKey: "budget:bill",
                category: "Utilities",
                merchant: "Electric Co",
                accountId: "pay",
                fundingSourceKey: null,
            },
        });
        expect(save.mock.calls[0][0]).not.toHaveProperty("amount");
    });
    it("separates keep-here money from transfers and shows the same contribution against its goal", async () => {
        await act(async () =>
            root.render(
                <>
                    <BudgetPayday
                        plan={plan}
                        heading={<h2>When your income arrives</h2>}
                    />
                    <GoalFunding plan={plan} goal={goal} />
                </>,
            ),
        );
        expect(container.textContent).toContain("Keep here");
        expect(container.textContent).toContain("Transfer");
        expect(container.textContent).toContain("$3,250.00");
        expect(container.textContent).toContain("$250.00");
        expect(container.textContent).toContain("Savings account");
        expect(container.textContent).toContain("Suggested transfers only");
    });
});
