import { createHash } from "node:crypto";
import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import type {
    AllocationPlan,
    BudgetAssignment,
} from "@repo/shared/budget/allocation-types";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BudgetPayday } from "../../app/components/wealth/budget/overview/payday";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));
vi.mock("../../app/components/wealth/forms/select-field", () => ({
    ListSelectField: ({
        label,
        value,
        items,
        onValueChange,
    }: {
        label: string;
        value: string;
        items: { label: string; value: string }[];
        onValueChange: (value: string) => void;
    }) => (
        <label>
            {label}
            <select
                aria-label={label}
                value={value}
                onChange={(event) => onValueChange(event.target.value)}
            >
                {items.map((item) => (
                    <option key={item.value} value={item.value}>
                        {item.label}
                    </option>
                ))}
            </select>
        </label>
    ),
}));

const testId = (value: string) =>
    `0${createHash("sha256").update(value).digest("hex").slice(0, 25).toUpperCase()}`;
function fixture(): AllocationPlan {
    const budgets = [
        {
            id: "salary",
            name: "Salary",
            amount: 4000,
            direction: "income" as const,
        },
        {
            id: "rent",
            name: "Rent income",
            amount: 2000,
            direction: "income" as const,
        },
        {
            id: "food",
            name: "Groceries",
            amount: 600,
            direction: "expense" as const,
        },
        {
            id: "bills",
            name: "Bills",
            amount: 1000,
            direction: "expense" as const,
        },
    ].map((item) => ({
        ...item,
        id: testId(item.id),
        frequency: "month" as const,
        currency: "AUD",
        nextDue: "2026-10-01",
    }));
    const assignments: BudgetAssignment[] = budgets.map((item, index) => ({
        sourceKey: `budget:${item.id}`,
        category: "Uncategorised",
        merchant: "",
        accountId: testId(index % 2 === 0 ? "a" : "b"),
        fundingSourceKey: null,
    }));

    return allocateBudget(
        composeBudgetPlan(
            { budgets, employments: [], rentals: [], liabilities: [] },
            "2026-10-14",
        ),
        assignments,
        [],
        [
            {
                id: testId("a"),
                name: "Everyday",
                currency: "AUD",
                institution: null,
                type: "SAVINGS",
            },
            {
                id: testId("b"),
                name: "Rental account",
                currency: "AUD",
                institution: null,
                type: "SAVINGS",
            },
        ],
        [],
    );
}

let root: Root, container: HTMLDivElement, plan: AllocationPlan;
const render = () => act(async () => root.render(<BudgetPayday plan={plan} />));
const select = (label: string) =>
    container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
async function choose(label: string, value: string) {
    const control = select(label);
    if (!control) throw new Error(`Missing ${label} control`);
    await act(async () => {
        control.value = value;
        control.dispatchEvent(new Event("change", { bubbles: true }));
    });
}

/** Finds the destination that currently keeps money in the paying account. */
const keptAccount = () =>
    [...container.querySelectorAll("button[aria-expanded]")].find((trigger) =>
        trigger.textContent?.includes("Keep here"),
    )?.textContent;
beforeEach(async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    plan = fixture();
    await render();
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it("defaults to all sources fortnightly and routes Keep here through the paying account", async () => {
    expect(select("Income source")?.selectedOptions[0]?.text).toBe(
        "All income",
    );
    expect(select("Pay frequency")?.value).toBe("all:fortnight");
    expect(container.textContent).toContain("$2,769.23");
    expect(select("Paying from")?.value).toBe(testId("a"));
    expect(keptAccount()).toContain("Everyday");
    await choose("Paying from", testId("b"));
    expect(keptAccount()).toContain("Rental account");
    expect(container.textContent).toContain("$2,769.23");
    await choose("Pay frequency", "all:month");
    expect(container.textContent).toContain("$6,000.00");
    expect(select("Paying from")?.value).toBe(testId("b"));
});

it("restores the receiving account display for an individual source or one shared account", async () => {
    await choose("Pay frequency", "all:month");
    await choose("Income source", `budget:${testId("salary")}`);
    expect(select("Paying from")).toBeNull();
    expect(select("Pay frequency")).toBeNull();
    expect(container.textContent).toContain("Paid into Everyday");
    expect(container.textContent).toContain("$4,000.00");
    plan.entries = plan.entries.map((entry) => ({
        ...entry,
        accountId: testId("a"),
    }));
    await choose("Income source", "all:fortnight");
    expect(select("Paying from")).toBeNull();
    expect(select("Pay frequency")?.value).toBe("all:month");
    expect(container.textContent).toContain("Paid into Everyday");
});

it("uses the saved default and falls back when its source is no longer available", async () => {
    plan.editor = {
        revision: "initial",
        categoryOrder: [],
        itemOrder: [],
        visibleColumns: [],
        showCategoryTotals: false,
        showCents: true,
        paydaySource: "all:month",
    };
    await render();
    expect(select("Pay frequency")?.value).toBe("all:month");
    plan.editor.paydaySource = `budget:${testId("salary")}`;
    await render();
    expect(select("Income source")?.value).toBe(`budget:${testId("salary")}`);
    plan.entries = plan.entries.filter(
        (entry) => entry.id !== `budget:${testId("salary")}`,
    );
    await render();
    expect(select("Pay frequency")?.value).toBe("all:fortnight");
});

it("shows setup guidance when no eligible income exists", async () => {
    plan.entries = plan.entries.filter(
        (entry) => entry.direction === "expense",
    );
    await render();
    expect(container.textContent).toContain("Configure income");
    expect(select("Income source")).toBeNull();
});
