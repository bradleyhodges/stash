import { createHash } from "node:crypto";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import type { SavingsAllocation } from "@repo/shared/budget/allocation-types";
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
import { BudgetAssignmentDialog } from "../../app/components/wealth/budget/items/assignment-dialog";
import { BudgetBreakdown } from "../../app/components/wealth/budget/overview/breakdown";
import { BudgetPayday } from "../../app/components/wealth/budget/overview/payday";
import { BudgetSavingsGoals } from "../../app/components/wealth/budget/overview/savings-goals";
import { GoalFunding } from "../../app/components/wealth/goals/funding";
import { money } from "../wealth/format";

const save = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlanCommand: () => save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const goal = {
    id: "goal_01ARZ3NDEKTSV4RRFFQ69G5FA0",
    name: "Buffer",
    currency: "AUD",
    targetAmount: 1000,
    savedAmount: 200,
    targetDate: null,
};
const allocation: SavingsAllocation = {
    id: "allocation_01ARZ3NDEKTSV4RRFFQ69G5FA1",
    name: "Emergency fund",
    preset: "emergency_fund",
    mode: "fixed",
    amount: 250,
    accountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FA2",
    goalId: "goal_01ARZ3NDEKTSV4RRFFQ69G5FA0",
    enabled: true,
};
const base = composeBudgetPlan(
    {
        budgets: [
            {
                id: "budget_01ARZ3NDEKTSV4RRFFQ69G5FA3",
                name: "Salary",
                currency: "AUD",
                direction: "income",
                amount: 4000,
                frequency: "month",
                nextDue: "2026-10-01",
            },
            {
                id: "budget_01ARZ3NDEKTSV4RRFFQ69G5FA4",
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
            sourceKey: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA3",
            category: "Salary",
            merchant: "",
            accountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FA3",
            fundingSourceKey: null,
        },
        {
            sourceKey: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA4",
            category: "Utilities",
            merchant: "Electric Co",
            accountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FA3",
            fundingSourceKey: null,
        },
    ],
    [allocation],
    [
        {
            id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA3",
            name: "Daily account",
            currency: "AUD",
            institution: "Bank",
            type: "TRANSACTION",
        },
        {
            id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA2",
            name: "Savings account",
            currency: "AUD",
            institution: "Bank",
            type: "SAVINGS",
        },
    ],
    [goal],
);

/** Stable valid identifiers keep fixtures on the production record-link path. */
const fixtureId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

/** Keep three real record currencies available while selecting one report. */
const currencyPlan = (currency: string) =>
    allocateBudget(
        composeBudgetPlan(
            {
                budgets: ["AUD", "NZD", "USD"].flatMap((code) => [
                    {
                        id: fixtureId(`${code}-income`),
                        name: `${code} salary`,
                        currency: code,
                        direction: "income",
                        amount: 4000,
                        frequency: "month",
                        nextDue: "2026-10-01",
                    },
                    {
                        id: fixtureId(`${code}-cost`),
                        name: `${code} utilities`,
                        currency: code,
                        direction: "expense",
                        amount: 500,
                        frequency: "month",
                        nextDue: "2026-10-01",
                    },
                ]),
                employments: [],
                rentals: [],
                liabilities: [],
            },
            "2026-10-09",
            currency,
        ),
        ["AUD", "NZD", "USD"].flatMap((code) =>
            ["income", "cost"].map((kind) => ({
                sourceKey: `budget:${fixtureId(`${code}-${kind}`)}`,
                category: `${code} bills`,
                merchant: "",
                accountId: fixtureId(`${code}-account`),
                fundingSourceKey: null,
            })),
        ),
        ["AUD", "NZD", "USD"].map((code) => ({
            ...allocation,
            id: fixtureId(`${code}-allocation`),
            currency: code,
            accountId: fixtureId(`${code}-account`),
            goalId: fixtureId(`${code}-goal`),
        })),
        ["AUD", "NZD", "USD"].map((code) => ({
            ...plan.accounts[0],
            id: fixtureId(`${code}-account`),
            name: `${code} account`,
            currency: code,
        })),
        ["AUD", "NZD", "USD"].flatMap((code) => [
            {
                ...goal,
                id: fixtureId(`${code}-goal`),
                name: `${code} buffer`,
                currency: code,
            },
            {
                ...goal,
                id: fixtureId(`${code}-spare-goal`),
                name: `${code} holiday`,
                currency: code,
            },
        ]),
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

/** Opens a payday destination and returns the panel associated with its trigger. */
const openPaydayDestination = async (name: string): Promise<HTMLElement> => {
    const trigger = [
        ...container.querySelectorAll<HTMLButtonElement>(
            "button[aria-expanded]",
        ),
    ].find((node) => node.textContent?.startsWith(name));
    if (!trigger) throw new Error(`Missing payday destination ${name}`);

    // Follow the accordion's accessible relationship to inspect this account's items
    await act(async () => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(
        trigger.getAttribute("aria-controls") ?? "",
    );
    if (!panel) throw new Error(`Missing payday details for ${name}`);

    return panel;
};

/** Exercise the labelled select even when its empty value uses a placeholder. */
const openSelect = async (name: string) => {
    const label = [
        ...document.querySelectorAll<HTMLLabelElement>("label"),
    ].find((node) => node.textContent === name);
    const trigger = label && document.getElementById(label.htmlFor);
    if (!trigger) throw new Error(`Missing ${name}`);
    await act(async () => trigger.click());
    const list = document.getElementById(
        trigger.getAttribute("aria-controls") ?? "",
    );
    if (!list) throw new Error(`Missing open ${name} choices`);

    return [...list.querySelectorAll<HTMLElement>('[role="option"]')];
};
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
    it.each(["AUD", "NZD", "USD"])(
        "renders %s breakdowns, payday routing and goal contributions without mixing currencies",
        async (currency) => {
            const current = currencyPlan(currency);
            const currentGoal = current.goals.find(
                (item) => item.id === fixtureId(`${currency}-goal`),
            );
            if (!currentGoal) throw new Error("Missing goal");
            await act(async () =>
                root.render(
                    <>
                        <BudgetBreakdown
                            plan={current}
                            heading={<h2>Breakdown</h2>}
                        />

                        <BudgetPayday plan={current} />

                        <BudgetSavingsGoals plan={current} />

                        <GoalFunding plan={current} goal={currentGoal} />
                    </>,
                ),
            );
            expect(container.textContent).toContain(money(1846.15, currency));
            expect(container.textContent).toContain(
                `${currency} bills${money(500, currency)}`,
            );
            expect(container.textContent).toContain(
                `${money(250, currency)} planned each month`,
            );
            expect(container.textContent).toContain(
                `Emergency fund${money(250, currency)} per month`,
            );
            expect(container.textContent).toContain("Keep here");
            expect(container.textContent).toContain(
                `This transfer plan includes ${currency} only`,
            );

            const paydayDetails = await openPaydayDestination(
                `${currency} account`,
            );
            expect(paydayDetails.textContent).toContain(
                `Emergency fund${money(115.38, currency)}`,
            );
            for (const other of ["AUD", "NZD", "USD"].filter(
                (code) => code !== currency,
            )) {
                expect(container.textContent).not.toContain(`${other} bills`);
                expect(container.textContent).not.toContain(`${other} account`);
            }
        },
    );
    it.each(["AUD", "NZD", "USD"])(
        "pins new %s allocation currency and limits destinations and goals to it",
        async (currency) => {
            const current = currencyPlan(currency);
            await act(async () =>
                root.render(
                    <AllocationDialog plan={current} preset="cash_savings" />,
                ),
            );
            await click("Cash savings");
            // A reporting preference refresh must not reinterpret an already open form.
            await act(async () =>
                root.render(
                    <AllocationDialog
                        plan={{
                            ...current,
                            currency: currency === "USD" ? "AUD" : "USD",
                        }}
                        preset="cash_savings"
                    />,
                ),
            );
            let options = await openSelect("Savings destination");
            expect(options.map((option) => option.textContent)).toEqual([
                "Choose an account later",
                `${currency} account`,
            ]);
            await act(async () => options[1].click());
            options = await openSelect("Linked savings goal (optional)");
            expect(options.map((option) => option.textContent)).toEqual([
                "No linked goal",
                `${currency} holiday`,
            ]);
            await act(async () => options[1].click());
            await submit();
            expect(save.mock.calls[0][0].allocation).toMatchObject({
                currency,
                mode: "remainder",
                accountId: fixtureId(`${currency}-account`),
                goalId: fixtureId(`${currency}-spare-goal`),
            });
        },
    );
    it("preserves the currency of an existing legacy allocation when the reporting default changes", async () => {
        await act(async () =>
            root.render(
                <AllocationDialog
                    plan={{ ...plan, currency: "NZD" }}
                    allocation={allocation}
                />,
            ),
        );
        await click("Edit Emergency fund allocation");
        await submit();
        expect(save.mock.calls[0][0].allocation).toMatchObject({
            currency: "AUD",
            amount: 250,
            accountId: allocation.accountId,
        });
    });
    it("opens a remainder preset and retains separate entity and request IDs after a failed save", async () => {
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
        save.mockRejectedValueOnce(new Error("Try again"));
        await submit();
        await submit();
        expect(save).toHaveBeenCalledTimes(2);
        const command = save.mock.calls[0][0];
        expect(save.mock.calls[1][0]).toEqual(command);
        expect(command.allocation).toMatchObject({
            name: "Cash savings",
            preset: "cash_savings",
            mode: "remainder",
            amount: 0,
            accountId: null,
            goalId: null,
            enabled: true,
        });
        expect(command.allocation.id).toMatch(
            /^allocation_[0-7][0-9A-HJKMNP-TV-Z]{25}$/,
        );
        expect(command.allocation.id).not.toBe(command.requestId);
    });
    it("retains the chosen account and text goal identity when editing a masked amount", async () => {
        await act(async () => root.render(<BudgetSavingsGoals plan={plan} />));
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
            id: "allocation_01ARZ3NDEKTSV4RRFFQ69G5FA1",
            amount: 1250.5,
            accountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FA2",
            goalId: "goal_01ARZ3NDEKTSV4RRFFQ69G5FA0",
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
                sourceKey: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA4",
                category: "Utilities",
                merchant: "Electric Co",
                accountId: "account_01ARZ3NDEKTSV4RRFFQ69G5FA3",
                fundingSourceKey: null,
            },
        });
        expect(save.mock.calls[0][0]).not.toHaveProperty("amount");
    });
    it("separates keep-here money from transfers and shows the same contribution against its goal", async () => {
        await act(async () =>
            root.render(
                <>
                    <BudgetPayday plan={plan} />

                    <GoalFunding plan={plan} goal={goal} />
                </>,
            ),
        );
        expect(container.textContent).toContain("Keep here");
        expect(container.textContent).toContain("Transfer");
        expect(container.textContent).toContain("All income");
        expect(container.textContent).toContain("Fortnightly");
        expect(container.textContent).toContain("$1,500.00");
        expect(container.textContent).not.toContain("Emergency fund$115.38");

        // The per-pay contribution appears under the receiving account when expanded
        const paydayDetails = await openPaydayDestination("Savings account");
        expect(paydayDetails.textContent).toContain("Emergency fund$115.38");
        expect(container.textContent).toContain("$250.00 planned each month");

        await click("About Payday plan");
        expect(document.body.textContent).toContain("Suggested transfers only");
    });
});
