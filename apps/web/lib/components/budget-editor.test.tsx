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
import { BudgetGridRowActions } from "../../app/components/wealth/budget/grid-row-actions";
import { BudgetItems } from "../../app/components/wealth/budget/items";
import {
    BudgetPlanProvider,
    useBudgetEditor,
} from "../../app/components/wealth/budget/plan-provider";
import { BudgetTabsAside } from "../../app/components/wealth/budget/tabs-aside";

const mocks = vi.hoisted(() => ({ save: vi.fn(), guard: vi.fn() }));
vi.mock("@/lib/wealth/use-unsaved-budget", () => ({
    useUnsavedBudget: mocks.guard,
}));
vi.mock("@/lib/transactions/client", () => ({
    useCashFlow: () => ({ data: undefined }),
}));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: () => ({ data: plan, error: null }),
    useBudgetPlanCommand: () => mocks.save,
}));
vi.mock("@/lib/wealth/bill-matching", () => ({
    useBillMatchingRules: () => ({ data: { rules: [] }, isPending: false }),
}));
vi.mock("../../app/components/wealth/matching/rule-dialog", () => ({
    BillRuleDialog: () => null,
}));
vi.mock("../../app/components/wealth/budget/legacy-items", () => ({
    LegacyBudgetItems: () => <div>Original table</div>,
}));
vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-pie-chart",
    () => ({
        EChartsPieChart: Object.assign(() => null, {
            Pie: () => null,
            Tooltip: () => null,
        }),
    }),
);
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" }, figtree: { className: "" } },
}));
vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_BRANDFETCH_CLIENT_ID: "test" } }));
const incomeId = "budget_01ARZ3NDEKTSV4RRFFQ69G5FA0";
const billId = "budget_01ARZ3NDEKTSV4RRFFQ69G5FA1";
const plan = allocateBudget(
    composeBudgetPlan(
        {
            budgets: [
                {
                    id: incomeId,
                    name: "Income",
                    direction: "income",
                    amount: 1000,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-10-01",
                },
                {
                    id: billId,
                    name: "Internet",
                    direction: "expense",
                    amount: 100,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-10-01",
                },
            ],
            employments: [],
            rentals: [],
            liabilities: [],
        },
        "2026-10-12",
    ),
    [
        {
            sourceKey: `budget:${billId}`,
            category: "Home & utilities",
            merchant: "Telco",
            accountId: null,
            fundingSourceKey: null,
        },
    ],
    [],
    [],
    [],
);
plan.categories = ["Insurance", "Pets"].map((name, index) => ({
    id: `category_01ARZ3NDEKTSV4RRFFQ69G5FA${index}`,
    name,
    group: "Group",
    colour: null,
    icon: null,
}));
let root: Root;
let container: HTMLDivElement;
let session: ReturnType<typeof useBudgetEditor>;
function Probe() {
    session = useBudgetEditor();
    return (
        <output data-testid="total">{session.preview?.monthlyExpenses}</output>
    );
}
function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);
    return node;
}
function button(text: string, scope: ParentNode = document) {
    const node = Array.from(
        scope.querySelectorAll<HTMLButtonElement>("button"),
    ).find((node) => node.textContent === text);
    if (!node) throw new Error(`Missing button ${text}`);
    return node;
}
async function openRowAction(name: string, label: string, keyboard = false) {
    const trigger = element<HTMLButtonElement>(
        `button[aria-label="Actions for ${name}"]`,
    );
    await act(async () => trigger.click());
    const item = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((node) => node.textContent?.trim() === label);
    if (!item) throw new Error(`Missing ${label} action`);
    await act(async () => {
        if (keyboard) {
            item.focus();
            item.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "Enter",
                    bubbles: true,
                    cancelable: true,
                }),
            );
        } else item.click();
    });
    return trigger;
}
async function input(selector: string, value: string) {
    await act(async () => {
        const field = element<HTMLInputElement>(selector);
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
    });
}
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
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
beforeEach(async () => {
    plan.editor = undefined;
    mocks.save.mockReset().mockResolvedValue({ success: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <BudgetPlanProvider>
                <Probe />
                <BudgetTabsAside />
                <BudgetItems />
            </BudgetPlanProvider>,
        ),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

describe("budget row action menus", () => {
    it.each(["Modify", "Archive"])(
        "keeps %s open after mouse and keyboard selection closes the menu",
        async (action) => {
            for (const keyboard of [false, true]) {
                const trigger = await openRowAction(
                    "Internet",
                    action,
                    keyboard,
                );
                await vi.waitFor(() => {
                    expect(document.querySelector('[role="menu"]')).toBeNull();
                    expect(
                        document.querySelector('[role="dialog"]'),
                    ).not.toBeNull();
                });
                const dialog = element('[role="dialog"]');
                expect(dialog.querySelector("h2")?.textContent).toBe(
                    action === "Modify" ? "Edit Internet" : "Archive Internet",
                );
                await act(async () => button("Cancel", dialog).click());
                await vi.waitFor(() => {
                    expect(
                        document.querySelector('[role="dialog"]'),
                    ).toBeNull();
                    expect(document.activeElement).toBe(trigger);
                });
                expect(session.dirty).toBe(false);
                expect(mocks.save).not.toHaveBeenCalled();
            }
        },
    );

    it("stages one archive without discarding other edits and persists it only on Save", async () => {
        await act(async () => session.beginEdit());
        const income = session.draft?.items.find(
            (item) => item.budget?.id === incomeId,
        );
        if (!income?.budget) throw new Error("Missing income fixture");
        const changedIncome = { ...income.budget, amount: 1250 };
        await act(async () =>
            session.updateItem({
                ...income,
                budget: changedIncome,
            }),
        );
        await openRowAction("Internet", "Archive");
        await act(async () =>
            button("Archive item", element('[role="dialog"]')).click(),
        );
        expect(session.draft?.deletedBudgetIds).toEqual([billId]);
        expect(
            session.preview?.entries.some((entry) => entry.sourceId === billId),
        ).toBe(false);
        expect(session.preview?.monthlyIncome).toBe(1250);
        expect(session.preview?.monthlyExpenses).toBe(0);
        expect(mocks.save).not.toHaveBeenCalled();
        await act(async () => session.save());
        expect(mocks.save).toHaveBeenCalledOnce();
        expect(mocks.save.mock.calls[0][0]).toMatchObject({
            action: "items.save",
            deletedBudgetIds: [billId],
            items: [
                expect.objectContaining({
                    budget: expect.objectContaining({ amount: 1250 }),
                }),
            ],
        });
    });

    it("starts an archive draft from view mode and restores the item on Cancel", async () => {
        expect(session.editing).toBe(false);
        await openRowAction("Internet", "Archive");
        await act(async () =>
            button("Archive item", element('[role="dialog"]')).click(),
        );
        expect(session.editing).toBe(true);
        expect(session.draft?.deletedBudgetIds).toEqual([billId]);
        await act(async () => session.cancelEdit());
        expect(
            session.preview?.entries.some((entry) => entry.sourceId === billId),
        ).toBe(true);
        expect(mocks.save).not.toHaveBeenCalled();
    });

    it.each([
        ["liability", "Liabilities"],
        ["employment", "Income"],
        ["rental", "Income"],
    ] as const)(
        "disables archive for %s and explains its source settings on focus",
        async (source, settings) => {
            const entry = {
                ...plan.entries[0],
                id: `${source}:linked`,
                source,
                name: "Linked item",
                budget: undefined,
            };
            await act(async () =>
                root.render(
                    <BudgetPlanProvider>
                        <Probe />
                        <BudgetGridRowActions entry={entry} />
                    </BudgetPlanProvider>,
                ),
            );
            await act(async () =>
                element<HTMLButtonElement>(
                    'button[aria-label="Actions for Linked item"]',
                ).click(),
            );
            const items = Array.from(
                document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
            );
            expect(items.map((item) => item.textContent?.trim())).toEqual([
                "Modify",
                "Archive",
            ]);
            const archive = items[1];
            expect(archive.getAttribute("aria-disabled")).toBe("true");
            await act(async () => archive.focus());
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 200));
            });
            await vi.waitFor(() =>
                expect(element('[role="tooltip"]').textContent).toContain(
                    `Archive this item in the ${settings} settings.`,
                ),
            );
            expect(archive.getAttribute("aria-describedby")).toBe(
                element('[role="tooltip"]').id,
            );
            await act(async () => {
                archive.click();
                archive.dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Enter",
                        bubbles: true,
                        cancelable: true,
                    }),
                );
                session.archiveItem(entry.id);
            });
            expect(document.querySelector('[role="dialog"]')).toBeNull();
            expect(session.draft).toBeNull();
            expect(mocks.save).not.toHaveBeenCalled();
        },
    );
});

describe("budget categories during a page visit", () => {
    const groupNames = () =>
        Array.from(
            container.querySelectorAll<HTMLTableSectionElement>(
                "tbody[data-budget-category]",
            ),
            (group) => group.dataset.budgetCategory,
        );

    it("keeps emptied and newly used categories through tab switches, Save and Cancel until the page remounts", async () => {
        await act(async () => session.beginEdit());
        expect(groupNames()).toEqual(["Income", "Home & utilities"]);
        await act(async () => session.selectItems([`budget:${billId}`], true));
        await act(async () =>
            session.bulkAction({ type: "category", category: "Pets" }),
        );
        expect(groupNames()).toEqual(["Income", "Pets", "Home & utilities"]);
        expect(
            element('[data-budget-category="Home & utilities"]').textContent,
        ).toContain("0 items");

        await act(async () =>
            root.render(
                <BudgetPlanProvider>
                    <Probe />
                </BudgetPlanProvider>,
            ),
        );
        await act(async () =>
            root.render(
                <BudgetPlanProvider>
                    <Probe />
                    <BudgetItems />
                </BudgetPlanProvider>,
            ),
        );
        expect(groupNames()).toContain("Home & utilities");
        await act(async () => session.save());
        expect(groupNames()).not.toContain("Pets");
        await act(async () => session.beginEdit());
        expect(groupNames()).toContain("Pets");
        await act(async () => session.cancelEdit());
        await act(async () => session.beginEdit());
        expect(groupNames()).toContain("Pets");

        await act(async () =>
            root.render(
                <BudgetPlanProvider key="next-visit">
                    <Probe />
                    <BudgetItems />
                </BudgetPlanProvider>,
            ),
        );
        await act(async () => session.beginEdit());
        expect(groupNames()).toEqual(["Income", "Home & utilities"]);
    });

    it("opens a category-free addition between Cancel and Save and forgets cancelled modal previews", async () => {
        await act(async () => session.beginEdit());
        const add = button("Add new item");
        expect(add.previousElementSibling?.textContent).toBe("Cancel");
        expect(add.nextElementSibling?.textContent).toBe("Save");
        await act(async () => add.click());
        expect(element<HTMLInputElement>('input[name="category"]').value).toBe(
            "Uncategorised",
        );
        await input('input[name="name"]', "New expense");
        expect(groupNames()).toContain("Uncategorised");
        await act(async () =>
            button("Cancel", element('[role="dialog"]')).click(),
        );
        expect(groupNames()).not.toContain("Uncategorised");
        expect(session.dirty).toBe(false);
        expect(mocks.save).not.toHaveBeenCalled();
    });

    it("remembers a newly added category after its last item is removed", async () => {
        await act(async () => session.beginEdit());
        await act(async () => button("Add new item").click());
        await input('input[name="name"]', "New expense");
        await input('input[name="amount"]', "75");
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        const added = session.draft?.items.find(
            (item) => item.budget?.name === "New expense",
        );
        if (!added) throw new Error("Missing new budget item");
        expect(added.category).toBe("Uncategorised");
        await act(async () => session.selectItems([added.sourceKey], true));
        await act(async () => session.bulkAction({ type: "delete" }));
        expect(groupNames()).toContain("Uncategorised");
        expect(
            element('[data-budget-category="Uncategorised"]').textContent,
        ).toContain("0 items");
        expect(button("Add item to Uncategorised")).toBeDefined();
    });
});

describe("budget table display preferences", () => {
    it("pins Income in view and edit mode with a disabled heading handle and movable rows", async () => {
        const firstGroup = () =>
            container
                .querySelector("tbody[data-budget-category]")
                ?.getAttribute("data-budget-category");
        expect(firstGroup()).toBe("Income");
        await act(async () => session.beginEdit());
        expect(firstGroup()).toBe("Income");
        const handle = element<HTMLButtonElement>(
            'button[aria-label="Move Income category"]',
        );
        expect(handle.hidden).toBe(true);
        expect(handle.disabled).toBe(true);
        expect(
            element<HTMLButtonElement>('button[aria-label="Move Income"]')
                .hidden,
        ).toBe(false);
        await act(async () =>
            session.setDraft((draft) =>
                draft
                    ? {
                          ...draft,
                          categoryOrder: [...draft.categoryOrder].reverse(),
                      }
                    : draft,
            ),
        );
        expect(firstGroup()).toBe("Income");
    });
    it("starts additions in the Income group as income and cancels the preview cleanly", async () => {
        await act(async () => session.beginEdit());
        await act(async () => button("Add item to Income").click());
        await input('input[name="name"]', "Other income");
        await input('input[name="amount"]', "75");
        expect(session.preview?.monthlyIncome).toBe(1075);
        expect(session.preview?.monthlyExpenses).toBe(100);
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        await act(async () =>
            button("Cancel", element('[role="dialog"]')).click(),
        );
        expect(session.preview?.monthlyIncome).toBe(1000);
        expect(session.dirty).toBe(false);
    });
    it("keeps the dialog mounted when switching an expense to income, then regroups on Apply", async () => {
        await openRowAction("Internet", "Modify");
        const label = Array.from(
            document.querySelectorAll<HTMLLabelElement>("label"),
        ).find((label) => label.textContent === "Type");
        const control = label && document.getElementById(label.htmlFor);
        if (!control) throw new Error("Missing type control");
        await act(async () => control.click());
        const option = Array.from(
            document.querySelectorAll<HTMLElement>('[role="option"]'),
        ).find((option) => option.textContent?.includes("Other income"));
        if (!option) throw new Error("Missing income option");
        await act(async () => option.click());
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(
            element(`[data-budget-item="budget:${billId}"]`).closest("tbody")
                ?.dataset.budgetCategory,
        ).toBe("Income");
        expect(session.preview?.monthlyIncome).toBe(1100);
        expect(session.preview?.monthlyExpenses).toBe(0);
        expect(mocks.save).not.toHaveBeenCalled();
    });
    const category = () =>
        element<HTMLTableSectionElement>(
            '[data-budget-category="Home & utilities"]',
        );
    async function display(showCategoryTotals: boolean, showCents: boolean) {
        plan.editor = {
            revision: "initial",
            categoryOrder: [],
            itemOrder: [],
            visibleColumns: ["monthly", "weekly", "yearly"],
            showCategoryTotals,
            showCents,
        };
        await act(async () =>
            root.render(
                <BudgetPlanProvider>
                    <Probe />
                    <BudgetTabsAside />
                    <BudgetItems />
                </BudgetPlanProvider>,
            ),
        );
    }
    it("defaults to hidden category amounts and visible cents", () => {
        expect(category().rows[0].textContent).not.toContain("$");
        expect(category().rows[1].textContent).toContain("$100.00");
        expect(category().rows[1].textContent).toContain("100%");
        const headings = Array.from(container.querySelectorAll("thead th")).map(
            (node) => node.textContent,
        );
        expect(headings).toEqual([
            "Item",
            expect.stringMatching(/^Payee/),
            "Amount",
            "Cadence",
            "Percent",
            "Account",
            "Priority",
            "Status",
            "Edit item",
        ]);
        expect(category().rows[1].textContent).not.toContain("$23.08");
    });
    it("edits the configured payment amount and updates the spending share before saving", async () => {
        await act(async () => session.beginEdit());
        await act(async () =>
            session.updateItem({
                sourceKey: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA3",
                category: "Home & utilities",
                merchant: "",
                accountId: null,
                fundingSourceKey: null,
                priority: "flexible",
                budget: {
                    id: "budget_01ARZ3NDEKTSV4RRFFQ69G5FA3",
                    name: "Weekly bill",
                    amount: 50,
                    frequency: "week",
                    direction: "expense",
                    currency: "AUD",
                    nextDue: "2026-10-12",
                },
            }),
        );
        const payment = element<HTMLInputElement>(
            'input[aria-label="Weekly bill payment amount in AUD"]',
        );
        expect(payment.value).toBe("50.00");
        expect(
            element(
                '[data-budget-item="budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA3"]',
            ).textContent,
        ).toContain("68.4%");
        await input(
            'input[aria-label="Weekly bill payment amount in AUD"]',
            "100",
        );
        expect(session.preview?.monthlyExpenses).toBe(533.33);
        expect(
            element(
                '[data-budget-item="budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA3"]',
            ).textContent,
        ).toContain("81.3%");
        expect(mocks.save).not.toHaveBeenCalled();
    });
    it("shows saved category totals and rounds display amounts without changing the budget", async () => {
        await display(true, false);
        expect(category().rows[0].textContent).toContain("$1,200");
        expect(category().textContent).not.toContain(".00");
        expect(category().textContent).not.toContain(".08");
        expect(category().rows[1].textContent).toContain("$23");
        expect(session.preview?.monthlyExpenses).toBe(100);
        await act(async () => session.beginEdit());
        const weekly = element<HTMLInputElement>(
            'input[aria-label="Internet weekly amount in AUD"]',
        );
        expect(weekly.value).toBe("23");
        await act(async () => weekly.focus());
        expect(weekly.value).toBe("23.08");
        await act(async () => weekly.blur());
        expect(weekly.value).toBe("23");
        expect(session.dirty).toBe(false);
    });
    it("formats category totals with cents and keeps them current during edits", async () => {
        await display(true, true);
        expect(category().rows[0].textContent).toContain("$23.08");
        await act(async () => session.beginEdit());
        await input(
            'input[aria-label="Internet monthly amount in AUD"]',
            "101.23",
        );
        expect(category().rows[0].textContent).toContain("$101.23");
        expect(category().rows[0].textContent).toContain("$1,214.76");
    });
});

describe("budget editor", () => {
    it("stages column-only changes and preserves preferences saved before editing", async () => {
        await act(async () => session.saveColumns(["monthly", "account"]));
        expect(mocks.save).toHaveBeenCalledWith(
            expect.objectContaining({ action: "preferences.save" }),
        );
        mocks.save.mockClear();
        await act(async () => session.beginEdit());
        await act(async () => session.saveColumns([]));
        expect(session.dirty).toBe(true);
        expect(mocks.save).not.toHaveBeenCalled();
        await act(async () => button("Cancel").click());
        expect(session.visibleColumns).toEqual(["monthly", "account"]);
        await act(async () => session.beginEdit());
        await act(async () => session.saveColumns([]));
        await act(async () => session.save());
        expect(mocks.save).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "items.save",
                visibleColumns: [],
            }),
        );
        expect(session.visibleColumns).toEqual([]);
    });

    it("clears invalid input and failed-save state when cancelling", async () => {
        await act(async () => session.beginEdit());
        await input('input[aria-label="Internet payment amount in AUD"]', "");
        expect(session.dirty).toBe(true);
        await act(async () => button("Cancel").click());
        expect(session.dirty).toBe(false);
        expect(mocks.guard).toHaveBeenLastCalledWith(false);
        await act(async () => session.beginEdit());
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "250",
        );
        mocks.save.mockRejectedValueOnce(new Error("Network unavailable"));
        await act(async () => session.save());
        expect(session.error).toBe("Network unavailable");
        const requestId = mocks.save.mock.calls[0][0].requestId;
        await act(async () => button("Cancel").click());
        expect(session.error).toBeNull();
        expect(session.preview).toBe(plan);
        expect(mocks.save).toHaveBeenCalledTimes(1);
        await act(async () => session.beginEdit());
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "250",
        );
        await act(async () => session.save());
        expect(mocks.save.mock.calls[1][0].requestId).not.toBe(requestId);
    });

    it("cancels every draft change, restores totals and columns, and starts clean next time", async () => {
        const confirm = vi.spyOn(window, "confirm");
        const originalColumns = [...session.visibleColumns];
        await act(async () => session.beginEdit());
        const original = session.draft;
        if (!original) throw new Error("Missing draft");
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "1250",
        );
        expect(container.textContent).toContain("125%");
        await act(async () => session.selectItems([`budget:${billId}`], true));
        await act(async () =>
            session.bulkAction({ type: "category", category: "Pets" }),
        );
        await act(async () =>
            session.bulkAction({ type: "priority", priority: "essential" }),
        );
        await act(async () =>
            session.updateRule({
                id: "matching_rule_01ARZ3NDEKTSV4RRFFQ69G5FA2",
                sourceKey: `budget:${incomeId}`,
                name: "Draft matching rule",
                currency: "AUD",
                enabled: true,
                merchantId: null,
                merchantName: "Acme",
                amount: null,
                amountTolerance: 0,
                intervalDays: null,
                intervalToleranceDays: 0,
                descriptionKeywords: [],
                seedTransactions: [],
            }),
        );
        await act(async () => session.bulkAction({ type: "delete" }));
        const budget = original.items[1].budget;
        if (!budget) throw new Error("Missing manual budget");
        await act(async () =>
            session.updateItem({
                ...original.items[1],
                sourceKey: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA4",
                budget: {
                    ...budget,
                    id: "budget_01ARZ3NDEKTSV4RRFFQ69G5FA4",
                    amount: 500,
                },
            }),
        );
        await act(async () => session.saveColumns(["monthly"]));
        await act(async () =>
            session.setDraft((current) =>
                current
                    ? {
                          ...current,
                          categoryOrder: [...current.categoryOrder].reverse(),
                          itemOrder: [...current.itemOrder].reverse(),
                      }
                    : current,
            ),
        );
        expect(session.dirty).toBe(true);
        await act(async () => button("Cancel").click());
        expect(confirm).not.toHaveBeenCalled();
        expect(mocks.save).not.toHaveBeenCalled();
        expect(session.editing).toBe(false);
        expect(session.dirty).toBe(false);
        expect(session.preview).toBe(plan);
        expect(session.visibleColumns).toEqual(originalColumns);
        expect(session.selectedItems).toEqual([]);
        expect(session.bulkMessage).toBeNull();
        expect(container.textContent).toContain("10%");
        expect(
            container.querySelector(
                '[aria-label="Planned expenses exceed monthly income"]',
            ),
        ).toBeNull();
        await act(async () => session.beginEdit());
        expect(session.draft).toEqual(original);
    });
    it("selects all and whole categories, and freezes selection while saving", async () => {
        await act(async () => session.beginEdit());
        await act(async () =>
            element<HTMLElement>(
                '[aria-label="Select all budget items"]',
            ).click(),
        );
        expect(session.selectedItems).toHaveLength(2);
        expect(
            element('[aria-label="Select all budget items"]').getAttribute(
                "aria-checked",
            ),
        ).toBe("true");
        await act(async () =>
            element<HTMLElement>(
                '[aria-label="Select all items in Home & utilities"]',
            ).click(),
        );
        expect(session.selectedItems).toHaveLength(1);
        expect(
            element('[aria-label="Select all budget items"]').getAttribute(
                "aria-checked",
            ),
        ).toBe("mixed");
        await act(async () =>
            session.bulkAction({ type: "priority", priority: "essential" }),
        );
        let finish: (() => void) | undefined;
        mocks.save.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve;
                }),
        );
        let saving: Promise<void> | undefined;
        await act(async () => {
            saving = session.save();
        });
        expect(
            element('[aria-label="Select all budget items"]').getAttribute(
                "aria-disabled",
            ),
        ).toBe("true");
        await act(async () =>
            element<HTMLElement>(
                '[aria-label="Select all budget items"]',
            ).click(),
        );
        expect(session.selectedItems).toHaveLength(1);
        expect(button("Move to").disabled).toBe(true);
        await act(async () => {
            finish?.();
            await saving;
        });
        expect(session.selectedItems).toHaveLength(0);
    });
    it("selects rows only in edit mode without marking the draft dirty and resets selection on exit", async () => {
        expect(
            container.querySelector('[aria-label="Select all budget items"]'),
        ).toBeNull();
        await act(async () => session.beginEdit());
        const select = element<HTMLElement>(
            '[role="checkbox"][aria-label="Select Internet"]',
        );
        await act(async () => select.click());
        expect(select.getAttribute("aria-checked")).toBe("true");
        expect(
            element('[aria-label="Select all budget items"]').getAttribute(
                "aria-checked",
            ),
        ).toBe("mixed");
        expect(
            element(
                '[aria-label="Select all items in Home & utilities"]',
            ).getAttribute("aria-checked"),
        ).toBe("true");
        expect(session.dirty).toBe(false);
        await act(async () => session.finishEdit());
        await act(async () => session.beginEdit());
        expect(
            element('[aria-label="Select Internet"]').getAttribute(
                "aria-checked",
            ),
        ).toBe("false");
    });
    it("moves and prioritises selected rows, then stages deletion until Save", async () => {
        await act(async () => session.beginEdit());
        await act(async () =>
            element<HTMLElement>(
                '[role="checkbox"][aria-label="Select Internet"]',
            ).click(),
        );
        await act(async () => button("Move to").click());
        const insurance = Array.from(
            document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
        ).find((node) => node.textContent === "Insurance");
        if (!insurance) throw new Error("Missing Insurance action");
        await act(async () => insurance.click());
        expect(
            session.draft?.items.find(
                (item) => item.sourceKey === `budget:${billId}`,
            )?.category,
        ).toBe("Insurance");
        expect(
            element('[aria-label="Select Internet"]').getAttribute(
                "aria-checked",
            ),
        ).toBe("true");
        await act(async () => button("Priority").click());
        const essential = Array.from(
            document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
        ).find((node) => node.textContent === "Essential");
        if (!essential) throw new Error("Missing Essential action");
        await act(async () => essential.click());
        expect(
            session.draft?.items.find(
                (item) => item.sourceKey === `budget:${billId}`,
            )?.priority,
        ).toBe("essential");
        await act(async () => button("Delete").click());
        expect(session.preview?.monthlyExpenses).toBe(0);
        expect(
            container.querySelector('[aria-label="Select Internet"]'),
        ).toBeNull();
        expect(session.dirty).toBe(true);
        expect(mocks.save).not.toHaveBeenCalled();
        await act(async () => session.save());
        expect(mocks.save.mock.calls[0][0].deletedBudgetIds).toEqual([billId]);
        expect(mocks.save.mock.calls[0][0].categoryOrder).toEqual([
            "Insurance",
            "Pets",
            "Uncategorised",
        ]);
    });
    it("keeps drag accessibility on persistent handles and preserves native table semantics", async () => {
        const category = element<HTMLTableSectionElement>(
            'tbody[data-budget-category="Home & utilities"]',
        );
        const row = element<HTMLTableRowElement>(
            `tr[data-budget-item="budget:${billId}"]`,
        );
        await vi.waitFor(() =>
            expect(
                category.querySelector("[aria-roledescription]") ??
                    category.getAttribute("aria-roledescription"),
            ).not.toBeNull(),
        );
        const expectTableSemantics = () => {
            for (const node of [category, row]) {
                for (const attribute of [
                    "role",
                    "tabindex",
                    "aria-disabled",
                    "aria-roledescription",
                    "aria-describedby",
                    "aria-grabbed",
                    "aria-pressed",
                ]) {
                    expect(node.getAttribute(attribute)).toBeNull();
                }
            }
        };
        expectTableSemantics();
        const handles = [
            element<HTMLButtonElement>(
                'button[aria-label="Move Home & utilities category"]',
            ),
            element<HTMLButtonElement>('button[aria-label="Move Internet"]'),
        ];
        for (const handle of handles) {
            expect(handle.hidden).toBe(true);
            expect(handle.disabled).toBe(true);
        }
        await act(async () => session.beginEdit());
        await vi.waitFor(() => {
            for (const handle of handles) {
                expect(handle.getAttribute("aria-disabled")).toBe("false");
            }
        });
        expectTableSemantics();
        for (const handle of handles) {
            expect(handle.isConnected).toBe(true);
            expect(handle.hidden).toBe(false);
            expect(handle.disabled).toBe(false);
        }
        await act(async () => session.finishEdit());
        await vi.waitFor(() => {
            for (const handle of handles) {
                expect(handle.getAttribute("aria-disabled")).toBe("true");
            }
        });
        expectTableSemantics();
        for (const handle of handles) {
            expect(handle.isConnected).toBe(true);
            expect(handle.hidden).toBe(true);
        }
    });

    it("replaces the Edit button before rendering the Save submit control", async () => {
        const edit = button("Edit budget");
        await act(async () => edit.click());
        expect(session.editing).toBe(true);
        expect(edit.isConnected).toBe(false);
        expect(button("Save")).not.toBe(edit);
        expect(mocks.save).not.toHaveBeenCalled();
    });

    it("shows an over-allocation warning immediately and saves draft columns with budget changes", async () => {
        await act(async () => session.beginEdit());
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "1250",
        );
        expect(container.textContent).toContain("125%");
        expect(
            container.querySelector(
                '[aria-label="Planned expenses exceed monthly income"]',
            ),
        ).not.toBeNull();
        await act(async () => session.saveColumns(["monthly", "account"]));
        expect(mocks.save).not.toHaveBeenCalled();
        expect(session.dirty).toBe(true);
        expect(session.preview?.monthlyExpenses).toBe(1250);
        expect(
            container.querySelector(
                'input[aria-label="Internet weekly amount in AUD"]',
            ),
        ).toBeNull();
        await act(async () => session.save());
        expect(mocks.save).toHaveBeenCalledTimes(1);
        expect(mocks.save.mock.calls[0][0]).toMatchObject({
            action: "items.save",
            visibleColumns: ["monthly", "account"],
        });
    });
    it("keeps the original table, shows populated categories in edit mode, and updates totals before saving", async () => {
        expect(container.textContent).toContain("Original table");
        await act(async () => button("Edit budget").click());
        expect(
            container.querySelector('[data-budget-category="Pets"]'),
        ).toBeNull();
        expect(container.textContent).not.toContain("Health & personal");
        expect(container.textContent).not.toContain("Needs matching");
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "250",
        );
        expect(session.preview?.monthlyExpenses).toBe(250);
        expect(session.dirty).toBe(true);
        expect(mocks.save).not.toHaveBeenCalled();
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "100",
        );
        expect(session.dirty).toBe(false);
    });
    it("keeps a failed draft and reuses the request ID when retrying", async () => {
        await act(async () => session.beginEdit());
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "250",
        );
        mocks.save.mockRejectedValueOnce(new Error("Network unavailable"));
        await act(async () => session.save());
        expect(session.editing).toBe(true);
        expect(session.error).toBe("Network unavailable");
        expect(session.preview?.monthlyExpenses).toBe(250);
        await act(async () => session.save());
        expect(mocks.save.mock.calls[0][0].requestId).toBe(
            mocks.save.mock.calls[1][0].requestId,
        );
        expect(session.editing).toBe(false);
    });
    it("previews new item amounts while the add dialog stays mounted and restores totals on Cancel", async () => {
        await act(async () => session.beginEdit());
        await act(async () => button("Add item to Home & utilities").click());
        await input('input[name="name"]', "Electricity");
        await input('input[name="amount"]', "75");
        expect(session.preview?.monthlyExpenses).toBe(175);
        expect(session.dirty).toBe(true);
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        await act(async () =>
            button("Cancel", element('[role="dialog"]')).click(),
        );
        expect(session.preview?.monthlyExpenses).toBe(100);
        expect(session.dirty).toBe(false);
    });
    it("applies edited dates and keeps category changes in the open dialog until Apply", async () => {
        await openRowAction("Internet", "Modify");
        await input('input[placeholder="DD/MM/YYYY"]', "20/11/2026");
        const categoryLabel = Array.from(
            document.querySelectorAll<HTMLLabelElement>("label"),
        ).find((label) => label.textContent === "Category");
        const categoryButton =
            categoryLabel && document.getElementById(categoryLabel.htmlFor);
        if (!categoryButton) throw new Error("Missing category control");
        await act(async () => categoryButton.click());
        const option = Array.from(
            document.querySelectorAll<HTMLElement>('[role="option"]'),
        ).find((option) => option.textContent?.includes("Insurance"));
        if (!option) throw new Error("Missing Insurance category");
        await act(async () => option.click());
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        const item = session.draft?.items.find(
            (item) => item.sourceKey === `budget:${billId}`,
        );
        expect(item?.budget?.nextDue).toBe("2026-11-20");
        expect(item?.category).toBe("Insurance");
        expect(mocks.save).not.toHaveBeenCalled();
    });
    it("blocks saving invalid amounts and freezes controls while a save is pending", async () => {
        await act(async () => session.beginEdit());
        await input('input[aria-label="Internet payment amount in AUD"]', "");
        expect(session.dirty).toBe(true);
        await act(async () => session.save());
        expect(mocks.save).not.toHaveBeenCalled();
        await input(
            'input[aria-label="Internet payment amount in AUD"]',
            "250",
        );
        let finish: (value: unknown) => void = () => {};
        mocks.save.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve;
                }),
        );
        let saving: Promise<void>;
        await act(async () => {
            saving = session.save();
        });
        expect(
            element<HTMLInputElement>(
                'input[aria-label="Internet payment amount in AUD"]',
            ).matches(":disabled"),
        ).toBe(true);
        expect(button("Cancel").disabled).toBe(true);
        await act(async () => button("Cancel").click());
        expect(session.editing).toBe(true);
        await act(async () => {
            finish({ success: true });
            await saving;
        });
        expect(session.editing).toBe(false);
    });
});
