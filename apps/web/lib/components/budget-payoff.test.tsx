import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { publicAllocationPlan } from "@repo/database/records/wire/budget";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { BudgetItemDialog } from "../../app/components/wealth/budget/items/item-dialog";
import { createBudgetDraft } from "../wealth/budget-editor";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test",
        instanceName: "Stash",
    }),
}));
vi.mock("@/lib/wealth/bill-matching", () => ({
    useBillMatchingRules: () => ({ data: { rules: [] }, isPending: false }),
}));
vi.mock("@/lib/wealth/payees", () => ({
    usePayeeSearch: (value: string) => value,
    usePayees: () => ({ data: { payees: [], pagination: { hasMore: false } } }),
}));
vi.mock("../../app/components/wealth/matching/rule-dialog", () => ({
    BillRuleDialog: () => null,
}));
vi.mock("@repo/design-system/components/evilcharts/charts/area-chart", () => ({
    EvilAreaChart: () => null,
    Area: () => null,
    XAxis: () => null,
    YAxis: () => null,
    Grid: () => null,
}));
vi.mock("@repo/design-system/components/evilcharts/ui/tooltip", () => ({
    ChartTooltip: () => null,
    ChartTooltipContent: () => null,
}));
vi.mock("../../app/components/wealth/budget/plan-provider", () => ({
    useBudgetEditor: () => editor,
    useBudgetPagePlan: () => ({ data: plan }),
}));

const plan = publicAllocationPlan(
    allocateBudget(
        composeBudgetPlan(
            {
                budgets: [],
                employments: [],
                rentals: [],
                liabilities: [
                    {
                        id: "00000000000000000000000001",
                        name: "Fixture loan",
                        type: "mortgage",
                        currency: "AUD",
                        startBalance: 10000,
                        currentBalance: 9000,
                        effectiveBalance: 9000,
                        interestRate: 6,
                        minimumPayment: 500,
                        frequency: "month",
                        linkedAccountId: null,
                        balanceSource: "manual",
                        bankObservedAt: null,
                        bankFreshness: null,
                    },
                ],
            },
            "2026-10-13",
        ),
        [],
        [],
        [],
        [],
    ),
);
const editor = {
    draft: createBudgetDraft(plan),
    beginEdit: vi.fn(),
    updateItem: vi.fn(),
    updateRule: vi.fn(),
    setModalItem: vi.fn(),
    setModalDirty: vi.fn(),
};
let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (media: string) => ({
            matches: true,
            media,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(async () => {
    vi.clearAllMocks();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root.render(<BudgetItemDialog entry={plan.entries[0]} />),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function button(text: string) {
    const found = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
        (node) =>
            node.textContent?.trim() === text ||
            node.getAttribute("aria-label") === text,
    );
    if (!found) throw new Error(`Missing button ${text}`);

    return found;
}
async function click(text: string) {
    await act(async () => button(text).click());
}
async function openPayoff() {
    await click("Edit Fixture loan");
    await click("Accelerated payoff");
}

it("switches tabs without dirtying an unchanged modal", async () => {
    await openPayoff();
    expect(
        document.querySelector('input[name="extraMonthlyPayment"]'),
    ).not.toBeNull();
    await click("Details");
    await click("Close");
    expect(editor.setModalDirty).not.toHaveBeenCalledWith(true);
    expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    expect(editor.updateItem).not.toHaveBeenCalled();
});

it("keeps changed payoff values across tabs and requires Cancel to discard", async () => {
    await openPayoff();
    await click("Use 10% higher payment: $550.00 per month");
    await click("Details");
    await click("Accelerated payoff");
    expect(
        document.querySelector<HTMLInputElement>(
            'input[name="extraMonthlyPayment"]',
        )?.value,
    ).toBe("50");
    expect(editor.setModalDirty).toHaveBeenCalledWith(true);
    await click("Close");
    expect(document.querySelector('[role="dialog"][data-open]')).not.toBeNull();
    await click("Cancel");
    expect(editor.updateItem).not.toHaveBeenCalled();
});

it("applies a selected increase using the prefixed loan reference", async () => {
    await openPayoff();
    await click("Use 20% higher payment: $600.00 per month");
    const form = document.querySelector("form");
    if (!form) throw new Error("Missing budget form");
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(editor.updateItem).toHaveBeenCalledWith(
        expect.objectContaining({
            sourceKey: "liability:liability_00000000000000000000000001",
            extraMonthlyPayment: 100,
        }),
    );
});
