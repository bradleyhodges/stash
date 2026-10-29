import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import type { BudgetItemsSaveResult } from "@repo/database/budget/editor-types";
import {
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@repo/design-system/components/tabs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import {
    BudgetPlanProvider,
    useBudgetEditor,
} from "../../app/components/wealth/budget/plan-provider";
import { UrlTabs } from "../../app/components/wealth/shared/url-tabs";

const mocks = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: () => ({ data: plan, error: null }),
    useBudgetPlanCommand: () => mocks.save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" }, figtree: { className: "" } },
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
                    nextDue: "2026-10-01",
                },
            ],
            employments: [],
            rentals: [],
            liabilities: [],
        },
        "2026-10-12",
    ),
    [],
    [],
    [],
    [],
);

let root: Root;
let container: HTMLDivElement;
let session: ReturnType<typeof useBudgetEditor>;
function Probe() {
    session = useBudgetEditor();

    return null;
}

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
beforeEach(async () => {
    history.replaceState({}, "", "/budget#items");
    mocks.save.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
        root.render(
            <BudgetPlanProvider>
                <Probe />
                <UrlTabs values={["overview", "items"]} defaultValue="overview">
                    <TabsList aria-label="Budget">
                        <TabsTrigger value="overview">Overview</TabsTrigger>
                        <TabsTrigger value="items">Items</TabsTrigger>
                    </TabsList>
                    <TabsContent value="overview">Budget overview</TabsContent>
                    <TabsContent value="items">Budget items</TabsContent>
                </UrlTabs>
            </BudgetPlanProvider>,
        ),
    );
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

it("keeps a pending save on Items and retains partial failures before allowing discard", async () => {
    let resolveSave!: (result: BudgetItemsSaveResult) => void;
    mocks.save.mockReturnValue(
        new Promise<BudgetItemsSaveResult>((resolve) => {
            resolveSave = resolve;
        }),
    );
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const notify = vi.spyOn(toast, "info").mockReturnValue("saving");
    await act(async () => session.beginEdit());
    const item = session.draft?.items.find(
        (row) => row.sourceKey === sourceKey,
    );
    if (!item?.budget) throw new Error("Missing budget item");
    const budget = item.budget;
    await act(async () =>
        session.updateItem({
            ...item,
            budget: { ...budget, amount: 125 },
        }),
    );
    let pending!: Promise<void>;
    await act(async () => {
        pending = session.save();
    });
    expect(session.saving).toBe(true);
    const overview = [
        ...container.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    ].find((tab) => tab.textContent === "Overview");
    if (!overview) throw new Error("Missing Overview tab");
    await act(async () => overview.click());
    expect(location.hash).toBe("#items");
    expect(
        container.querySelector('[role="tab"][aria-selected="true"]')
            ?.textContent,
    ).toBe("Items");
    expect(session.draft).not.toBeNull();
    expect(confirm).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledOnce();

    await act(async () => {
        resolveSave({
            success: true,
            revision: "next",
            savedSourceKeys: [],
            savedRuleIds: [],
            deletedBudgetIds: [],
            failures: [
                {
                    kind: "item",
                    sourceKey,
                    error: "Choose an available account",
                },
            ],
        });
        await pending;
    });
    expect(location.hash).toBe("#items");
    expect(session.saving).toBe(false);
    expect(session.dirty).toBe(true);
    expect(session.error).toContain("Internet: Choose an available account");
    expect(
        session.draft?.items.find((row) => row.sourceKey === sourceKey)?.budget
            ?.amount,
    ).toBe(125);
    await act(async () => overview.click());
    expect(confirm).toHaveBeenCalledWith(
        "Discard your unsaved budget changes and switch tabs?",
    );
    expect(location.hash).toBe("#overview");
    expect(session.draft).toBeNull();
    expect(session.dirty).toBe(false);
});
