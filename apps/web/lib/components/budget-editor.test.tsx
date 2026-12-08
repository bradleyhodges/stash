import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import {
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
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
import { BudgetItemsPanel } from "../../app/components/wealth/budget/items";
import { BudgetItems } from "../../app/components/wealth/budget/items/editor";
import { BudgetGridRowActions } from "../../app/components/wealth/budget/items/grid-row-actions";
import {
    BudgetPlanProvider,
    useBudgetEditor,
} from "../../app/components/wealth/budget/plan-provider";
import { BudgetTabsAside } from "../../app/components/wealth/budget/tabs-aside";
import { UrlTabs } from "../../app/components/wealth/shared/url-tabs";

const mocks = vi.hoisted(() => ({
    save: vi.fn(),
    guard: vi.fn(),
    chart: vi.fn(),
    matchingDialog: vi.fn(),
}));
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
vi.mock("@/lib/wealth/payees", () => ({
    usePayeeSearch: (value: string) => value,
    usePayees: () => ({ data: { payees: [], pagination: { hasMore: false } } }),
}));
vi.mock("../../app/components/wealth/matching/rule-dialog", () => ({
    BillRuleDialog: (props: Record<string, unknown>) => {
        mocks.matchingDialog(props);

        return null;
    },
}));
vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-pie-chart",
    () => ({
        EChartsPieChart: Object.assign(
            (props: Record<string, unknown>) => {
                mocks.chart(props);

                return null;
            },
            {
                Pie: () => null,
                Tooltip: () => null,
            },
        ),
    }),
);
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
async function selectField(label: string) {
    const field = Array.from(
        (
            document.querySelector('[role="dialog"]') ?? document
        ).querySelectorAll<HTMLLabelElement>("label"),
    ).find((node) => node.textContent === label);
    const trigger = field && document.getElementById(field.htmlFor);
    if (!trigger) throw new Error(`Missing ${label}`);
    await act(async () => trigger.click());

    return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}
async function editAmount(value: string, name = "Internet") {
    await openRowAction(name, "Modify");
    await input('input[name="amount"]', value);
    await act(async () =>
        button("Apply to budget", element('[role="dialog"]')).click(),
    );
    expect(
        [...document.querySelectorAll('[aria-invalid="true"]')].map(
            (node) =>
                document.querySelector(`label[for="${node.id}"]`)
                    ?.textContent ?? node.getAttribute("name"),
        ),
    ).toEqual([]);
    await vi.waitFor(() =>
        expect(document.querySelector('[role="dialog"]')).toBeNull(),
    );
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
    vi.spyOn(window, "confirm").mockReturnValue(true);
    plan.editor = undefined;
    mocks.save.mockReset().mockResolvedValue({ success: true });
    mocks.chart.mockClear();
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

it("shows the budget draft again after switching away from the Items tab", async () => {
    const previous = window.location.href;
    window.history.replaceState(null, "", "/budget#items");
    try {
        await act(async () =>
            root.render(
                <BudgetPlanProvider>
                    <Probe />

                    <UrlTabs
                        values={["overview", "items"]}
                        defaultValue="overview"
                    >
                        <TabsList>
                            <TabsTrigger value="overview">Overview</TabsTrigger>

                            <TabsTrigger value="items">
                                Budget items
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="overview">
                            Budget summary
                        </TabsContent>

                        <BudgetItemsPanel />
                    </UrlTabs>
                </BudgetPlanProvider>,
            ),
        );
        await vi.waitFor(() =>
            expect(
                container.querySelector("#budget-items-form"),
            ).not.toBeNull(),
        );

        await act(async () => session.beginEdit());
        await editAmount("135");
        expect(session.preview?.monthlyExpenses).toBe(135);

        await act(async () => button("Overview").click());
        expect(container.textContent).toContain("Budget summary");
        expect(container.querySelector("#budget-items-form")).toBeNull();

        await act(async () => button("Budget items").click());
        expect(window.location.hash).toBe("#items");
        expect(container.querySelector("#budget-items-form")).not.toBeNull();
        expect(session.dirty).toBe(true);
        expect(session.preview?.monthlyExpenses).toBe(135);
    } finally {
        window.history.replaceState(null, "", previous);
    }
});

describe("budget row action menus", () => {
    it.each(["AUD", "NZD", "USD"])(
        "creates a budget item in the %s plan currency and previews its amount",
        async (currency) => {
            const originalCurrency = plan.currency;
            plan.currency = currency;
            try {
                await act(async () => session.beginEdit());
                await act(async () => button("Add new item").click());
                await input('input[name="name"]', `${currency} new expense`);
                await input('input[name="amount"]', "75");
                await act(async () =>
                    element<HTMLFormElement>(
                        '[role="dialog"] form',
                    ).dispatchEvent(
                        new Event("submit", {
                            bubbles: true,
                            cancelable: true,
                        }),
                    ),
                );
                const added = session.draft?.items.find(
                    (item) => item.budget?.name === `${currency} new expense`,
                );
                expect(added?.budget).toMatchObject({ currency, amount: 75 });
                expect(session.preview).toMatchObject({
                    currency,
                    monthlyExpenses: currency === "AUD" ? 175 : 75,
                });
            } finally {
                await act(async () => session.cancelEdit());
                plan.currency = originalCurrency;
            }
        },
    );
    it("sorts categories and keeps repeated category choices until Apply", async () => {
        await openRowAction("Internet", "Modify");
        const dialog = element('[role="dialog"]');
        for (const category of [
            "Pets",
            "Insurance",
            "Home & utilities",
            "Pets",
        ]) {
            const choices = await selectField("Category");
            const names = choices
                .filter(
                    (option) => option.getAttribute("aria-disabled") !== "true",
                )
                .map((option) => option.textContent?.trim() ?? "");
            expect(names).toEqual(
                [...names].sort((a, b) => a.localeCompare(b)),
            );
            const selected = choices.find(
                (option) => option.textContent?.trim() === category,
            );
            if (!selected) throw new Error("Missing category choice");
            await act(async () => selected.click());
            expect(dialog.isConnected).toBe(true);
            expect(
                element<HTMLInputElement>('input[name="category"]').value,
            ).toBe(category);
            expect(
                session.draft?.items.find(
                    (item) => item.sourceKey === `budget:${billId}`,
                )?.category,
            ).toBe("Home & utilities");
        }
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(
            session.draft?.items.find(
                (item) => item.sourceKey === `budget:${billId}`,
            )?.category,
        ).toBe("Pets");
    });

    it("sorts compatible pay-from accounts and keeps Not assigned first", async () => {
        const accounts = plan.accounts;
        plan.accounts = [
            {
                id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA1",
                name: "Zebra spending",
                currency: "AUD",
                type: "transaction",
                institution: null,
            },
            {
                id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA2",
                name: "Alpha bills",
                currency: "AUD",
                type: "transaction",
                institution: null,
            },
            {
                id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA3",
                name: "Foreign account",
                currency: "USD",
                type: "transaction",
                institution: null,
            },
        ];
        try {
            await openRowAction("Internet", "Modify");
            const choices = await selectField("Pay from account");
            expect(choices.map((option) => option.textContent?.trim())).toEqual(
                ["Not assigned", "Alpha bills", "Zebra spending"],
            );
        } finally {
            plan.accounts = accounts;
        }
    });

    it("keeps a new item dialog mounted while its category changes repeatedly", async () => {
        await act(async () => session.beginEdit());
        await act(async () => button("Add item to Home & utilities").click());
        const dialog = element('[role="dialog"]');
        await input('input[name="name"]', "New subscription");
        await input('input[name="amount"]', "25");
        for (const category of ["Pets", "Insurance", "Pets"]) {
            const choices = await selectField("Category");
            const option = choices.find(
                (choice) => choice.textContent?.trim() === category,
            );
            if (!option) throw new Error("Missing category choice");
            await act(async () => option.click());
            expect(dialog.isConnected).toBe(true);
            expect(element<HTMLInputElement>('input[name="name"]').value).toBe(
                "New subscription",
            );
            expect(
                element<HTMLInputElement>('input[name="category"]').value,
            ).toBe(category);
            expect(session.preview?.monthlyExpenses).toBe(125);
            expect(
                session.tablePlan?.entries.some(
                    (entry) => entry.name === "New subscription",
                ),
            ).toBe(false);
        }
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(
            session.draft?.items.find(
                (item) => item.budget?.name === "New subscription",
            )?.category,
        ).toBe("Pets");
    });

    it("keeps the allocation chart unchanged when table filters hide all items", async () => {
        const before = mocks.chart.mock.lastCall?.[0].data;
        await input('input[name="budgetSearch"]', "No matching expense");
        expect(container.querySelector("[data-budget-item]")).toBeNull();
        expect(mocks.chart.mock.lastCall?.[0].data).toEqual(before);
    });

    it("keeps category choices in a new item with a full category catalogue", async () => {
        const previousCategories = plan.categories;
        const names = [
            "ATM cash",
            "Alcohol",
            "Bank fees",
            "Bills",
            "Business",
            "Car insurance",
            "Car maintenance",
            "Clothing",
            "Coffee",
            "Donations",
            "Education",
            "Entertainment",
            "Fitness",
            "Fuel",
            "Gifts",
            "Groceries",
            "Health",
            "Hobbies",
            "Home & utilities",
            "Insurance",
            "Internet",
            "Investments",
            "Mortgage",
            "Personal care",
            "Pets",
            "Public transport",
            "Rates",
            "Rent",
            "Restaurants",
            "Savings",
            "Subscriptions",
            "Taxi",
            "Travel",
            "Treats and wants",
            "Uncategorised",
            "Water",
        ];
        plan.categories = names.map((name, index) => ({
            id: `category_${"0".repeat(24)}${String(index).padStart(2, "0")}`,
            name,
            group: "Group",
            colour: null,
            icon: null,
        }));
        try {
            await act(async () => session.beginEdit());
            await act(async () => button("Add new item").click());
            await input('input[name="name"]', "Budget check");
            for (const category of [
                "Hobbies",
                "Subscriptions",
                "Business",
                "Treats and wants",
            ]) {
                const choices = await selectField("Category");
                expect(choices.length).toBeGreaterThan(30);
                const option = choices.find(
                    (choice) => choice.textContent?.trim() === category,
                );
                if (!option) throw new Error("Missing category choice");
                await act(async () => {
                    option.dispatchEvent(
                        Object.assign(
                            new MouseEvent("pointerdown", { bubbles: true }),
                            { pointerType: "mouse" },
                        ),
                    );
                    option.dispatchEvent(
                        new MouseEvent("mousedown", { bubbles: true }),
                    );
                    option.dispatchEvent(
                        Object.assign(
                            new MouseEvent("pointerup", { bubbles: true }),
                            { pointerType: "mouse" },
                        ),
                    );
                    option.dispatchEvent(
                        new MouseEvent("mouseup", { bubbles: true }),
                    );
                    option.click();
                });
                expect(
                    element<HTMLInputElement>('input[name="category"]').value,
                ).toBe(category);
                expect(
                    element<HTMLInputElement>('input[name="name"]').value,
                ).toBe("Budget check");
            }
            await act(async () =>
                button("Apply to budget", element('[role="dialog"]')).click(),
            );
            expect(
                session.draft?.items.find(
                    (item) => item.budget?.name === "Budget check",
                )?.category,
            ).toBe("Treats and wants");
        } finally {
            plan.categories = previousCategories;
        }
    });

    it("retains description and normalized tags in the staged item", async () => {
        await openRowAction("Internet", "Modify");
        await act(async () => {
            const field = element<HTMLTextAreaElement>(
                'textarea[name="description"]',
            );
            Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                "value",
            )?.set?.call(field, "Shared household connection");
            field.dispatchEvent(new Event("input", { bubbles: true }));
        });
        for (const tag of ["home", "recurring", "home"]) {
            await input('input[name="tags"]', tag);
            await act(async () =>
                element<HTMLInputElement>('input[name="tags"]').dispatchEvent(
                    new KeyboardEvent("keydown", {
                        key: "Enter",
                        bubbles: true,
                        cancelable: true,
                    }),
                ),
            );
        }
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(
            session.draft?.items.find(
                (item) => item.sourceKey === `budget:${billId}`,
            ),
        ).toMatchObject({
            description: "Shared household connection",
            tags: ["home", "recurring"],
        });
        expect(mocks.save).not.toHaveBeenCalled();
    });

    it.each([true, false])(
        "applies selected payment details without saving early (all fields: %s)",
        async (allFields) => {
            await act(async () => session.beginEdit());
            const original = session.draft?.items.find(
                (item) => item.sourceKey === `budget:${billId}`,
            );
            if (!original) throw new Error("Missing bill fixture");
            const payeeId = "payee_01ARZ3NDEKTSV4RRFFQ69G5FA0";
            await act(async () => session.updateItem({ ...original, payeeId }));
            await openRowAction("Internet", "Modify");
            await input('input[name="amount"]', "112");
            expect(
                mocks.matchingDialog.mock.lastCall?.[0].source,
            ).toMatchObject({
                amount: 112,
                merchant: "Telco",
                frequency: "month",
                nextDue: "2026-10-01",
            });
            const onApply = mocks.matchingDialog.mock.lastCall?.[0].onApply;
            const rule = {
                id: "matching_rule_01ARZ3NDEKTSV4RRFFQ69G5FA2",
                sourceKey: `budget:${billId}`,
                name: "Internet payments",
                currency: "AUD",
                enabled: true,
                merchantId: null,
                merchantName: "New Telco",
                amount: 125,
                amountTolerance: 0,
                intervalDays: 61,
                intervalToleranceDays: 5,
                descriptionKeywords: [],
                seedTransactions: [],
            };
            await act(async () =>
                onApply(
                    rule,
                    allFields
                        ? {
                              amount: 125,
                              merchant: "New Telco",
                              frequency: "two-months",
                              nextDue: "2026-12-01",
                          }
                        : { nextDue: "2026-12-01" },
                ),
            );
            expect(
                element<HTMLInputElement>('input[name="amount"]').value,
            ).toBe(allFields ? "125.00" : "112.00");
            expect(
                element<HTMLInputElement>('input[name="frequency"]').value,
            ).toBe(allFields ? "two-months" : "month");
            expect(session.preview?.monthlyExpenses).toBe(
                allFields ? 62.5 : 112,
            );
            await act(async () =>
                element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                    new Event("submit", { bubbles: true, cancelable: true }),
                ),
            );
            expect(
                session.draft?.items.find(
                    (item) => item.sourceKey === `budget:${billId}`,
                ),
            ).toMatchObject({
                merchant: allFields ? "New Telco" : "Telco",
                payeeId: allFields ? null : payeeId,
                budget: {
                    amount: allFields ? 125 : 112,
                    frequency: allFields ? "two-months" : "month",
                    nextDue: "2026-12-01",
                },
            });
            expect(session.draft?.matchingRules).toContainEqual(rule);
            expect(mocks.save).not.toHaveBeenCalled();
        },
    );

    it("keeps chart keys CSS-safe while retaining the complete category label", () => {
        const props = mocks.chart.mock.lastCall?.[0];
        expect(props.config[props.data[1].key].label).toBe("Home & utilities");
        expect(
            Object.keys(props.config).every((key) => /^[a-z0-9-]+$/.test(key)),
        ).toBe(true);
        expect(props.config[props.data[1].key].colors.light[0]).toMatch(
            /^#[0-9a-f]{6}$/,
        );
        expect(
            container.querySelector(
                '[aria-label="Budget allocation categories"]',
            )?.textContent,
        ).toContain("Home & utilities");
    });

    it("keeps failed items editable after a partial save and retries against the new revision", async () => {
        await act(async () => session.beginEdit());
        for (const id of [incomeId, billId]) {
            const item = session.draft?.items.find(
                (item) => item.budget?.id === id,
            );
            if (!item?.budget) throw new Error("Missing fixture");
            const budget = item.budget;
            await act(async () =>
                session.updateItem({
                    ...item,
                    budget: {
                        ...budget,
                        amount: budget.amount + 50,
                    },
                }),
            );
        }
        mocks.save.mockResolvedValueOnce({
            success: true,
            revision: "next",
            savedSourceKeys: [`budget:${incomeId}`],
            savedRuleIds: [],
            deletedBudgetIds: [],
            failures: [
                {
                    kind: "item",
                    sourceKey: `budget:${billId}`,
                    error: "Choose available account",
                },
            ],
        });
        await act(async () => session.save());
        expect(session.dirty).toBe(true);
        expect(session.editing).toBe(true);
        expect(session.error).toContain("Internet");
        expect(session.preview?.monthlyExpenses).toBe(150);
        const requestId = mocks.save.mock.calls[0][0].requestId;
        await act(async () => session.save());
        expect(mocks.save.mock.calls[1][0]).toMatchObject({
            expectedRevision: "next",
        });
        expect(mocks.save.mock.calls[1][0].requestId).not.toBe(requestId);
        await act(async () => session.cancelEdit());
        expect(session.dirty).toBe(false);
        expect(session.error).toBeNull();
    });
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
        expect(add.parentElement?.contains(button("Cancel"))).toBe(true);
        expect(add.parentElement?.contains(button("Save"))).toBe(true);
        await act(async () => add.click());
        expect(element<HTMLInputElement>('input[name="category"]').value).toBe(
            "Uncategorised",
        );
        await input('input[name="name"]', "New expense");
        expect(groupNames()).not.toContain("Uncategorised");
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
            paydaySource: "all:fortnight",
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
        expect(
            element(
                '[data-budget-item="budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FA3"]',
            ).textContent,
        ).toContain("68.4%");
        await openRowAction("Weekly bill", "Modify");
        expect(element<HTMLInputElement>('input[name="amount"]').value).toBe(
            "50.00",
        );
        await input('input[name="amount"]', "100");
        expect(session.preview?.monthlyExpenses).toBe(533.33);
        await act(async () =>
            button("Apply to budget", element('[role="dialog"]')).click(),
        );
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
        expect(category().rows[1].textContent).toContain("$23");
        await openRowAction("Internet", "Modify");
        expect(element<HTMLInputElement>('input[name="amount"]').value).toBe(
            "100.00",
        );
        await act(async () =>
            button("Cancel", element('[role="dialog"]')).click(),
        );
        expect(
            session.preview?.entries.find((entry) => entry.sourceId === billId)
                ?.amount,
        ).toBe(100);
        expect(session.dirty).toBe(false);
    });
    it("formats category totals with cents and keeps them current during edits", async () => {
        await display(true, true);
        expect(category().rows[0].textContent).toContain("$23.08");
        await act(async () => session.beginEdit());
        await editAmount("101.23");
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
        await act(async () =>
            button(session.dirty ? "Discard changes" : "Cancel").click(),
        );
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
        await openRowAction("Internet", "Modify");
        await input('input[name="amount"]', "");
        expect(
            element<HTMLInputElement>('input[name="amount"]').validity.valid,
        ).toBe(false);
        expect(session.dirty).toBe(true);
        await act(async () =>
            button("Cancel", element('[role="dialog"]')).click(),
        );
        expect(session.dirty).toBe(false);
        expect(mocks.guard).toHaveBeenLastCalledWith(
            false,
            expect.any(Function),
            false,
        );
        await vi.waitFor(() =>
            expect(document.querySelector('[role="dialog"]')).toBeNull(),
        );
        await act(async () =>
            button(session.dirty ? "Discard changes" : "Cancel").click(),
        );
        await act(async () => session.beginEdit());
        await editAmount("250");
        mocks.save.mockRejectedValueOnce(new Error("Network unavailable"));
        await act(async () => session.save());
        expect(session.error).toBe("Network unavailable");
        const requestId = mocks.save.mock.calls[0][0].requestId;
        await act(async () =>
            button(session.dirty ? "Discard changes" : "Cancel").click(),
        );
        expect(session.error).toBeNull();
        expect(session.preview).toBe(plan);
        expect(mocks.save).toHaveBeenCalledTimes(1);
        await act(async () => session.beginEdit());
        await editAmount("250");
        await act(async () => session.save());
        expect(mocks.save.mock.calls[1][0].requestId).not.toBe(requestId);
    });

    it("cancels every draft change, restores totals and columns, and starts clean next time", async () => {
        const confirm = vi.spyOn(window, "confirm");
        const originalColumns = [...session.visibleColumns];
        await act(async () => session.beginEdit());
        const original = session.draft;
        if (!original) throw new Error("Missing draft");
        await editAmount("1250");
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
        await act(async () =>
            button(session.dirty ? "Discard changes" : "Cancel").click(),
        );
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
                '[aria-label="Planned spending and savings exceed monthly income"]',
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
        await editAmount("1250");
        expect(container.textContent).toContain("125%");
        expect(
            container.querySelector(
                '[aria-label="Planned spending and savings exceed monthly income"]',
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
    it("shows populated categories in both modes and updates totals before saving", async () => {
        expect(container.querySelectorAll("[data-budget-item]")).toHaveLength(
            2,
        );
        await act(async () => button("Edit budget").click());
        expect(
            container.querySelector('[data-budget-category="Pets"]'),
        ).toBeNull();
        expect(container.textContent).not.toContain("Health & personal");
        expect(container.textContent).not.toContain("Needs matching");
        await editAmount("250");
        expect(session.preview?.monthlyExpenses).toBe(250);
        expect(session.dirty).toBe(true);
        expect(mocks.save).not.toHaveBeenCalled();
        await editAmount("100");
        expect(session.dirty).toBe(false);
    });
    it("keeps a failed draft and reuses the request ID when retrying", async () => {
        await act(async () => session.beginEdit());
        await editAmount("250");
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
        await openRowAction("Internet", "Modify");
        await input('input[name="amount"]', "");
        expect(session.dirty).toBe(true);
        await act(async () =>
            button("Apply to budget", element('[role="dialog"]')).click(),
        );
        expect(
            document.querySelector('[role="dialog"][data-open]'),
        ).not.toBeNull();
        expect(
            session.draft?.items.find(
                (item) => item.sourceKey === `budget:${billId}`,
            )?.budget?.amount,
        ).toBe(100);
        expect(mocks.save).not.toHaveBeenCalled();
        await input('input[name="amount"]', "250");
        await act(async () =>
            button("Apply to budget", element('[role="dialog"]')).click(),
        );
        await vi.waitFor(() =>
            expect(document.querySelector('[role="dialog"]')).toBeNull(),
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
            element<HTMLButtonElement>(
                'button[aria-label="Actions for Internet"]',
            ).disabled,
        ).toBe(true);
        expect(button("Discard changes").disabled).toBe(true);
        await act(async () =>
            button(session.dirty ? "Discard changes" : "Cancel").click(),
        );
        expect(session.editing).toBe(true);
        await act(async () => {
            finish({ success: true });
            await saving;
        });
        expect(session.editing).toBe(false);
    });
});
