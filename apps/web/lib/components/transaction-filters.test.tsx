import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { TransactionFilters } from "../../app/components/wealth/transactions/filters";
import { TransactionDateFilter } from "../../app/components/wealth/transactions/filters/date-filter";
import { TransactionSelectionFilter } from "../../app/components/wealth/transactions/filters/selection-filter";
import { initialTransactionFilters } from "../../app/components/wealth/transactions/filters/state";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
let root: Root, container: HTMLDivElement;
const apply = vi.fn();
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
    apply.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function button(text: string) {
    const found = [...document.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === text,
    );
    if (!found) throw new Error(`Missing button ${text}`);

    return found;
}
async function click(text: string) {
    await act(async () => button(text).click());
}

it("replaces the search draft after URL navigation and clears an unsubmitted draft", async () => {
    const value = initialTransactionFilters(
        new URLSearchParams("search=first&range=all"),
    );
    const render = async (search: string) => {
        await act(async () =>
            root.render(
                <TransactionFilters
                    value={{ ...value, search, from: "2026-10-01" }}
                    onChange={apply}
                    busy={false}
                />,
            ),
        );
    };
    await render("first");
    await render("second");
    expect(
        container.querySelector<HTMLInputElement>('input[type="search"]')
            ?.value,
    ).toBe("second");
    await render("");
    const field = container.querySelector<HTMLInputElement>(
        'input[type="search"]',
    );
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, "unfinished");
        field?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(field?.value).toBe("unfinished");
    await click("Clear filters");
    expect(
        container.querySelector<HTMLInputElement>('input[type="search"]')
            ?.value,
    ).toBe("");
    expect(apply).toHaveBeenCalledWith(
        expect.objectContaining({ search: "", from: "", page: 1 }),
    );
});

it("allows multiple selections, applies together, and discards cancelled drafts", async () => {
    await act(async () =>
        root.render(
            <TransactionSelectionFilter
                label="Accounts"
                options={[
                    { value: "a", label: "Everyday" },
                    { value: "b", label: "Savings" },
                ]}
                value={["a"]}
                onApply={apply}
            />,
        ),
    );
    await click("Accounts · 1");
    const checks = [
        ...document.querySelectorAll<HTMLButtonElement>('[role="checkbox"]'),
    ];
    expect(checks).toHaveLength(2);
    await act(async () => checks[1].click());
    expect(apply).not.toHaveBeenCalled();
    await click("Apply (2)");
    expect(apply).toHaveBeenLastCalledWith(["a", "b"]);
    await click("Accounts · 1");
    await click("Clear selection");
    await act(async () =>
        document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        ),
    );
    await click("Accounts · 1");
    expect(button("Apply (1)")).toBeTruthy();
    await click("Clear selection");
    await click("Apply");
    expect(apply).toHaveBeenLastCalledWith([]);
});

it("searches the account name when the visible label contains rich content", async () => {
    await act(async () =>
        root.render(
            <TransactionSelectionFilter
                label="Accounts"
                value={[]}
                onApply={apply}
                options={[
                    {
                        value: "a",
                        label: "Everyday",
                        content: <span>Everyday</span>,
                    },
                    {
                        value: "b",
                        label: "Holiday savings",
                        content: <span>Holiday savings</span>,
                    },
                ]}
            />,
        ),
    );
    await click("All accounts");
    const search = document.querySelector<HTMLInputElement>(
        'input[type="search"]',
    );
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(search, "holiday");
        search?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const checks = [
        ...document.querySelectorAll<HTMLElement>('[role="checkbox"]'),
    ];
    expect(checks).toHaveLength(1);
    expect(checks[0].closest("label")?.textContent).toBe("Holiday savings");
    await act(async () => checks[0].click());
    await click("Apply (1)");
    expect(apply).toHaveBeenCalledWith(["b"]);
});

it("shows all requested presets, updates the draft range and applies only on confirmation", async () => {
    await act(async () =>
        root.render(
            <TransactionDateFilter
                value={{ from: "", to: "" }}
                onApply={apply}
            />,
        ),
    );
    await click("All time");
    for (const name of [
        "Last 24 hours",
        "Last 7 days",
        "Last 14 days",
        "Last 30 days",
        "Last 3 months",
        "Last 12 months",
    ])
        expect(button(name)).toBeTruthy();
    expect(button("Apply range").disabled).toBe(true);
    await click("Last 7 days");
    expect(apply).not.toHaveBeenCalled();
    expect(button("Apply range").disabled).toBe(false);
    expect(
        document.querySelectorAll('input[type="datetime-local"]'),
    ).toHaveLength(2);
    await click("Apply range");
    const range = apply.mock.calls[0][0];
    expect(range.preset).toBe("7d");
    expect(Date.parse(range.to) - Date.parse(range.from)).toBe(7 * 86400000);
});

it("keeps the applied range when a date edit is cancelled and supports clearing to all time", async () => {
    await act(async () =>
        root.render(
            <TransactionDateFilter
                value={{ from: "2026-10-01", to: "2026-10-10" }}
                onApply={apply}
            />,
        ),
    );
    const trigger = container.querySelector<HTMLButtonElement>("button");
    await act(async () => trigger?.click());
    await click("Last 24 hours");
    await click("Cancel");
    expect(apply).not.toHaveBeenCalled();
    await act(async () => trigger?.click());
    expect(
        document.querySelector<HTMLInputElement>('input[type="datetime-local"]')
            ?.value,
    ).toBe("2026-10-01T00:00");
    await click("All time");
    expect(apply).toHaveBeenCalledWith({ from: "", to: "" });
});

it("selects calendar days and moves keyboard focus to the adjacent day", async () => {
    await act(async () =>
        root.render(
            <TransactionDateFilter
                value={{ from: "2026-10-01", to: "2026-10-10" }}
                onApply={apply}
            />,
        ),
    );
    await act(async () =>
        container.querySelector<HTMLButtonElement>("button")?.click(),
    );
    const day = () =>
        document.querySelector<HTMLButtonElement>(
            'button[aria-label*="October 12th"]',
        );
    expect(day()).not.toBeNull();
    await act(async () => day()?.click());
    expect(button("Apply range").disabled).toBe(false);
    expect(
        [
            ...document.querySelectorAll<HTMLInputElement>(
                'input[type="datetime-local"]',
            ),
        ].map((input) => input.value),
    ).toEqual(["2026-10-01T00:00", "2026-10-12T23:59"]);
    await act(async () => {
        day()?.focus();
        day()?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
        );
    });
    expect(document.activeElement?.getAttribute("aria-label")).toContain(
        "October 13th",
    );
});

it.each([
    { from: "2026-10-01", to: "" },
    { from: "", to: "2026-10-10" },
])("applies an open-ended date range %j", async (value) => {
    await act(async () =>
        root.render(<TransactionDateFilter value={value} onApply={apply} />),
    );
    await act(async () =>
        container.querySelector<HTMLButtonElement>("button")?.click(),
    );
    expect(button("Apply range").disabled).toBe(false);
    await click("Apply range");
    expect(apply).toHaveBeenCalledWith(value);
});
