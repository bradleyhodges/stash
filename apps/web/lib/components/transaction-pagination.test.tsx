import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { TransactionPagination } from "../../app/components/wealth/transactions/pagination";

let root: Root, container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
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
const button = (name: string) => {
    const found = container.querySelector<HTMLButtonElement>(
        `button[aria-label="${name}"]`,
    );
    if (!found) throw new Error(`Missing ${name} button`);

    return found;
};

it("shows exact ranges and navigates first, previous, next and last pages", async () => {
    const onPage = vi.fn();
    await act(async () =>
        root.render(
            <TransactionPagination
                page={2}
                limit={10}
                total={31}
                busy={false}
                onPage={onPage}
                onLimit={vi.fn()}
            />,
        ),
    );
    expect(container.textContent).toContain("11–20 of 31");
    for (const name of [
        "First page",
        "Previous page",
        "Next page",
        "Last page",
    ])
        await act(async () => button(name).click());
    expect(onPage.mock.calls.map((call) => call[0])).toEqual([1, 1, 3, 4]);
    expect(
        container.querySelector('button[role="combobox"]')?.getAttribute("id"),
    ).toBe(container.querySelector("label")?.htmlFor);
});
it("disables impossible navigation and all controls while fetching", async () => {
    const props = { limit: 10, onPage: vi.fn(), onLimit: vi.fn() };
    await act(async () =>
        root.render(
            <TransactionPagination
                {...props}
                page={1}
                total={0}
                busy={false}
            />,
        ),
    );
    expect(container.textContent).toContain("0–0 of 0");
    for (const name of [
        "First page",
        "Previous page",
        "Next page",
        "Last page",
    ])
        expect(button(name).disabled).toBe(true);
    await act(async () =>
        root.render(
            <TransactionPagination
                {...props}
                page={4}
                total={31}
                busy={false}
            />,
        ),
    );
    expect(container.textContent).toContain("31–31 of 31");
    expect(button("First page").disabled).toBe(false);
    expect(button("Next page").disabled).toBe(true);
    await act(async () =>
        root.render(
            <TransactionPagination {...props} page={2} total={31} busy />,
        ),
    );
    expect(
        [...container.querySelectorAll("button")].every((b) => b.disabled),
    ).toBe(true);
});

it("counts paired transfers as entries without offering an empty extra page", async () => {
    await act(async () =>
        root.render(
            <TransactionPagination
                page={2}
                limit={10}
                total={11}
                grouped
                busy={false}
                onPage={vi.fn()}
                onLimit={vi.fn()}
            />,
        ),
    );
    expect(container.querySelector("label")?.textContent).toBe(
        "Entries per page",
    );
    expect(container.textContent).toContain("11–11 of 11 entries");
    expect(button("Next page").disabled).toBe(true);
});
