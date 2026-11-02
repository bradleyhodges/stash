import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { RuleDialog } from "../../app/components/wealth/rules/rule-dialog";
import type { TransactionRule } from "../transactions/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("../transactions/client", () => ({
    useTransactionCommand: () => save,
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const rule: TransactionRule = {
    id: "rule_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    name: "Mortgage",
    pattern: "FROM 467707421",
    category: "Rent & Mortgage",
    direction: "income",
    isTransfer: true,
    enabled: true,
};
const categories = [
    {
        id: "category_01ARZ3NDEKTSV4RRFFQ69G5FAV",
        name: "Rent & Mortgage",
        group: "Home",
        colour: null,
        icon: null,
    },
];
let container: HTMLDivElement, root: Root;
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
    vi.spyOn(window, "confirm").mockReturnValue(true);
    save.mockReset().mockResolvedValue(undefined);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});
function element<T extends HTMLElement>(selector: string): T {
    const found = document.querySelector<T>(selector);
    if (!found) throw new Error(`Missing ${selector}`);

    return found;
}
async function click(label: string) {
    await act(async () =>
        element<HTMLButtonElement>(`button[aria-label="${label}"]`).click(),
    );
}
async function fill(index: number, value: string) {
    const input = element<HTMLInputElement>(
        `input[aria-label="Condition ${index}"]`,
    );
    await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set;
        if (!setter) throw new Error("Missing input value setter");
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function open(value = rule) {
    await act(async () =>
        root.render(<RuleDialog rule={value} categories={categories} />),
    );
    await click("Edit Mortgage");
}
async function submit() {
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}
async function join(index: number, value: "AND" | "OR") {
    const labels = Array.from(document.querySelectorAll("label"));
    const label = labels.find(
        (item) => item.textContent === `Join for condition ${index}`,
    );
    const control = label && document.getElementById(label.htmlFor);
    if (!control) throw new Error("Missing join selector");
    await act(async () => control.click());
    const option = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((item) => item.textContent === value);
    if (!option) throw new Error("Missing join option");
    await act(async () => option.click());
}
async function cancel() {
    const button = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ).find((item) => item.textContent === "Cancel");
    if (!button) throw new Error("Missing cancel button");
    await act(async () => button.click());
}

it("adds AND/OR phrases, shows their groups and saves the complete expression", async () => {
    await open();
    expect(element<HTMLInputElement>('input[name="pattern"]').value).toBe(
        rule.pattern,
    );
    expect(
        document.querySelector('[aria-label="Remove condition 1"]'),
    ).toBeNull();
    await click("Add condition after 1");
    expect(document.activeElement).toBe(
        element('input[aria-label="Condition 2"]'),
    );
    await fill(2, "  MORTGAGE  ");
    await click("Add condition after 2");
    await fill(3, "HOME LOAN");
    await join(3, "OR");
    expect(document.querySelectorAll('[data-group-start="true"]')).toHaveLength(
        2,
    );
    expect(element("output").textContent).toBe(
        '("FROM 467707421" AND "MORTGAGE") OR "HOME LOAN"',
    );
    await submit();
    expect(save).toHaveBeenCalledWith({
        action: "rule.save",
        rule: {
            ...rule,
            conditions: [["FROM 467707421", "MORTGAGE"], ["HOME LOAN"]],
        },
    });
});

it("creates one prefixed rule identity and retains it after a failed save", async () => {
    await act(async () =>
        root.render(
            <RuleDialog
                initial={rule}
                categories={categories}
                trigger={
                    <button type="button" aria-label="Create rule">
                        Create rule
                    </button>
                }
            />,
        ),
    );
    await click("Create rule");
    save.mockRejectedValueOnce(new Error("Try again"));
    await submit();
    const created = save.mock.calls[0][0];
    expect(created.rule.id).toMatch(/^rule_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(created.rule.id).not.toBe(rule.id);
    await submit();
    expect(save.mock.calls[1][0]).toEqual(created);
});

it("preserves edits and grouped conditions on failed save, but cancels unsaved changes on reopening", async () => {
    await open({
        ...rule,
        conditions: [[rule.pattern, "MORTGAGE"], ["HOME LOAN"]],
    });
    await click("Remove condition 1");
    expect(element<HTMLInputElement>('input[name="pattern"]').value).toBe(
        "MORTGAGE",
    );
    expect(document.activeElement).toBe(element('input[name="pattern"]'));
    save.mockRejectedValueOnce(new Error("Please try again"));
    await submit();
    expect(element('[role="alert"]').textContent).toBe("Please try again");
    expect(element<HTMLInputElement>('input[name="pattern"]').value).toBe(
        "MORTGAGE",
    );
    expect(save.mock.calls[0][0].rule.conditions).toEqual([
        ["MORTGAGE"],
        ["HOME LOAN"],
    ]);
    await submit();
    expect(save.mock.calls[1][0]).toEqual(save.mock.calls[0][0]);
    await click("Edit Mortgage");
    expect(element<HTMLInputElement>('input[name="pattern"]').value).toBe(
        rule.pattern,
    );
    await fill(1, "Unsaved changes");
    await cancel();
    await click("Edit Mortgage");
    expect(element<HTMLInputElement>('input[name="pattern"]').value).toBe(
        rule.pattern,
    );
});

it("rejects incomplete phrases instead of dropping them and broadening a rule", async () => {
    await open();
    await click("Add condition after 1");
    await fill(2, "   ");
    await submit();
    expect(save).not.toHaveBeenCalled();
    expect(element('[role="alert"]').textContent).toContain(
        "Condition 2 is required",
    );
    expect(
        document.querySelectorAll("input[data-condition-input]"),
    ).toHaveLength(2);
});

it("bounds additions at twenty phrases and allows adding again after removal", async () => {
    await open({
        ...rule,
        conditions: [
            Array.from({ length: 20 }, (_, index) => `Phrase ${index + 1}`),
        ],
    });
    expect(
        element<HTMLButtonElement>(
            'button[aria-label="Add condition after 20"]',
        ).disabled,
    ).toBe(true);
    await click("Remove condition 10");
    expect(
        document.querySelectorAll("input[data-condition-input]"),
    ).toHaveLength(19);
    expect(
        element<HTMLButtonElement>(
            'button[aria-label="Add condition after 19"]',
        ).disabled,
    ).toBe(false);
});
