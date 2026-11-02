import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MergePayeeDialog } from "../../app/components/wealth/payees/merge-payee-dialog";

const mocks = vi.hoisted(() => ({ query: vi.fn(), save: vi.fn() }));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" }, figtree: { className: "" } },
}));
vi.mock("@/lib/wealth/payees", () => ({
    usePayees: mocks.query,
    usePayeeSearch: (value: string) => value,
    usePayeeCommand: () => mocks.save,
}));
const source = {
    id: "payee_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    name: "Acme Water",
    archivedAt: null,
    budgetItemCount: 2,
};
const target = {
    ...source,
    id: "payee_01ARZ3NDEKTSV4RRFFQ69G5FAW",
    name: "Acme Utilities",
};
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.getAnimations = () => [];
    mocks.query.mockReturnValue({
        data: { payees: [source, target], pagination: { hasMore: false } },
        error: null,
        isFetching: false,
    });
    mocks.save.mockReset().mockResolvedValue({ success: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function button(text: string) {
    const match = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((item) => item.textContent?.trim() === text);
    if (!match) throw new Error(`Missing button: ${text}`);

    return match;
}
async function open() {
    await act(async () => root.render(<MergePayeeDialog payee={source} />));
    expect(mocks.query).toHaveBeenLastCalledWith(
        { search: "", limit: 30 },
        false,
    );
    await act(async () => button("Merge").click());
    expect(button("Merge payees").disabled).toBe(true);
    expect(document.body.textContent).toContain("2 budget items will move");
    const selector =
        document.querySelector<HTMLButtonElement>('[role="combobox"]');
    if (!selector) throw new Error("Missing payee selector");
    await act(async () => selector.click());
    const options = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ];
    expect(options.some((item) => item.textContent === source.name)).toBe(
        false,
    );
    const option = options.find((item) => item.textContent === target.name);
    if (!option) throw new Error("Missing target option");
    await act(async () => option.click());
}
it("requires an explicit target and submits both references and the reviewed count", async () => {
    await open();
    await act(async () => button("Merge payees").click());
    expect(mocks.save).toHaveBeenCalledWith({
        action: "merge",
        id: source.id,
        targetId: target.id,
        expectedItemCount: 2,
    });
});
it("keeps the choice and shows a stale-count error when another edit changed references", async () => {
    mocks.save.mockRejectedValue(
        new Error("Refresh Payees and review the merge again."),
    );
    await open();
    await act(async () => button("Merge payees").click());
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
        "review the merge again",
    );
    expect(document.querySelector('[role="combobox"]')?.textContent).toContain(
        target.name,
    );
});
