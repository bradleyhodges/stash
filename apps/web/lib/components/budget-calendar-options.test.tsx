import type { RoutedEntry } from "@repo/database/budget/allocation-types";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { BudgetItemDialog } from "../../app/components/wealth/budget/item-dialog";
import { BudgetLinkedItem } from "../../app/components/wealth/budget/linked-item";
import {
    BudgetPlanProvider,
    useBudgetEditor,
} from "../../app/components/wealth/budget/plan-provider";

vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: () => ({ data: plan, error: null }),
    useBudgetPlanCommand: () => vi.fn(),
}));
vi.mock("@/lib/wealth/use-unsaved-budget", () => ({
    useUnsavedBudget: vi.fn(),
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
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" }, figtree: { className: "" } },
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test",
        instanceName: "Stash",
    }),
}));

const budgetId = "budget_01ARZ3NDEKTSV4RRFFQ69G5FA1";
const sourceKey = `budget:${budgetId}`;
const plan = allocateBudget(
    composeBudgetPlan(
        {
            budgets: [
                {
                    id: budgetId,
                    name: "Internet",
                    direction: "expense",
                    amount: 100,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-10-15",
                },
            ],
            employments: [],
            rentals: [],
            liabilities: [],
        },
        "2026-10-14",
    ),
    [],
    [],
    [],
    [],
);
const entry = { ...plan.entries[0] };
let root: Root;
let container: HTMLDivElement;
let session: ReturnType<typeof useBudgetEditor>;
function Probe() {
    session = useBudgetEditor();

    return null;
}
function checkbox(index: number) {
    const node =
        document.querySelectorAll<HTMLElement>('[role="checkbox"]')[index];
    if (!node) throw new Error(`Missing checkbox ${index}`);

    return node;
}
function button(label: string) {
    const node = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((node) => node.textContent === label);
    if (!node) throw new Error(`Missing ${label}`);

    return node;
}
async function open(current?: RoutedEntry) {
    await act(async () =>
        root.render(
            <BudgetPlanProvider>
                <Probe />
                <BudgetItemDialog
                    entry={current}
                    trigger={<button type="button">Open</button>}
                />
            </BudgetPlanProvider>,
        ),
    );
    await act(async () => button("Open").click());
}

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (media: string) => ({
            matches: false,
            media,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    history.replaceState({}, "", "/budget#items");
    plan.entries = [{ ...entry }];
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it("defaults new items to visible in Bills with reminders off", async () => {
    await open();
    expect(checkbox(0).getAttribute("aria-checked")).toBe("true");
    expect(checkbox(1).getAttribute("aria-checked")).toBe("false");
    expect(
        document.querySelector('a[href="/settings/notifications"]'),
    ).not.toBeNull();
});

it("opens a requested item directly and notifies the parent when dismissed", async () => {
    const closed = vi.fn();
    await act(async () =>
        root.render(
            <BudgetPlanProvider>
                <BudgetItemDialog
                    entry={entry}
                    initiallyOpen
                    onClose={closed}
                />
            </BudgetPlanProvider>,
        ),
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        "Edit Internet",
    );
    expect(location.pathname + location.hash).toBe("/budget#items");
    await act(async () => button("Cancel").click());
    expect(closed).toHaveBeenCalledOnce();
});

it("resolves a Bills edit link after the plan loads and keeps a dismissed link closed", async () => {
    history.replaceState(
        {},
        "",
        `/budget?item=${encodeURIComponent(sourceKey)}#items`,
    );
    const render = (entries: RoutedEntry[]) =>
        act(async () =>
            root.render(
                <BudgetPlanProvider>
                    <Probe />
                    <BudgetLinkedItem entries={entries} />
                </BudgetPlanProvider>,
            ),
        );
    await render([]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await render([entry]);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
        "Edit Internet",
    );
    expect(session.editing).toBe(true);
    expect(location.hash).toBe("#items");
    await act(async () => button("Cancel").click());
    await render([{ ...entry }]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("copies saved preferences and applies independent changes to the budget draft", async () => {
    const current: RoutedEntry = {
        ...entry,
        showInBillsCalendar: false,
        notifyUpcomingPayments: true,
    };
    plan.entries = [current];
    await open(current);
    expect(checkbox(0).getAttribute("aria-checked")).toBe("false");
    expect(checkbox(1).getAttribute("aria-checked")).toBe("true");
    await act(async () => checkbox(1).click());
    expect(checkbox(0).getAttribute("aria-checked")).toBe("false");
    await act(async () => button("Apply to budget").click());
    expect(
        session.draft?.items.find((item) => item.sourceKey === sourceKey),
    ).toMatchObject({
        showInBillsCalendar: false,
        notifyUpcomingPayments: false,
    });
});

it("shows both preferences for linked sources and preserves them in the draft", async () => {
    const linked: RoutedEntry = {
        ...entry,
        id: "employment:employment_01ARZ3NDEKTSV4RRFFQ69G5FA1",
        sourceId: "employment_01ARZ3NDEKTSV4RRFFQ69G5FA1",
        source: "employment",
        direction: "income",
        budget: undefined,
        showInBillsCalendar: true,
        notifyUpcomingPayments: false,
    };
    plan.entries = [linked];
    await open(linked);
    expect(document.body.textContent).toContain(
        "You can organise this item here",
    );
    await act(async () => checkbox(0).click());
    await act(async () => checkbox(1).click());
    await act(async () => button("Apply to budget").click());
    expect(
        session.draft?.items.find((item) => item.sourceKey === linked.id),
    ).toMatchObject({
        showInBillsCalendar: false,
        notifyUpcomingPayments: true,
    });
});
