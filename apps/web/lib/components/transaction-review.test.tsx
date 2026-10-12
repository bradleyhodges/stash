import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RuleDialog } from "../../app/components/wealth/rules/rule-dialog";
import { ReviewTransaction } from "../../app/components/wealth/transactions/review-dialog";
import type { Transaction, TransactionCategory } from "../transactions/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("../transactions/client", () => ({
    useTransactionCommand: () => save,
}));
vi.mock("../wealth/budget-plan", () => ({
    useBudgetPlan: () => ({ data: { entries: [] } }),
}));
vi.mock("../wealth/bill-matching", () => ({
    useBillMatchingRules: () => ({ data: { rules: [] } }),
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));

const categories: TransactionCategory[] = [
    {
        id: "other",
        name: "Everything Else",
        group: "Other",
        colour: null,
        icon: null,
    },
    {
        id: "entertainment",
        name: "Entertainment",
        group: "Lifestyle",
        colour: null,
        icon: null,
    },
];
const transaction: Transaction = {
    id: "txn_01M4QMYT73B7FANB0FQAXJ2601",
    connectionId: "connection_01M4QMYT73B7FANB0FQAXJ2601",
    accountId: "account_01M4QMYT73B7FANB0FQAXJ2601",
    accountName: "Everyday",
    date: "2026-10-10",
    description: "PAYPAL *USENETBLOCK 123456",
    merchant: "UsenetBlock",
    merchantId: null,
    amount: -8.99,
    currency: "AUD",
    status: "posted",
    category: "Everything Else",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
};
let root: Root, container: HTMLDivElement;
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
    history.replaceState({}, "", "/transactions");
    save.mockReset().mockResolvedValue(undefined);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
function element<T extends HTMLElement>(
    scope: ParentNode,
    selector: string,
): T {
    const found = scope.querySelector<T>(selector);
    if (!found) throw new Error(`Missing ${selector}`);
    return found;
}
function button(scope: ParentNode, text: string) {
    const found = Array.from(scope.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === text,
    );
    if (!found) throw new Error(`Missing button ${text}`);
    return found;
}
async function open(row = transaction, catalogue = categories) {
    await act(async () =>
        root.render(
            <ReviewTransaction transaction={row} categories={catalogue} />,
        ),
    );
    await act(async () =>
        element<HTMLButtonElement>(
            container,
            '[data-slot="dialog-trigger"]',
        ).click(),
    );
    return element<HTMLDivElement>(document, '[role="dialog"]');
}
async function choose(dialog: HTMLElement, name: string) {
    await act(async () =>
        element<HTMLButtonElement>(dialog, '[role="combobox"]').click(),
    );
    const option = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((item) => item.textContent?.trim() === name);
    if (!option) throw new Error(`Missing category ${name}`);
    await act(async () => option.click());
}
async function submit(dialog: HTMLElement) {
    await act(async () =>
        element<HTMLFormElement>(dialog, "form").dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
}

it("opens a prefilled rule above review and saves only the rule while preserving the review draft", async () => {
    const review = await open();
    expect(
        review.querySelector('input[name="category"][type="text"]'),
    ).toBeNull();
    await choose(review, "Entertainment");
    const note = element<HTMLInputElement>(review, 'input[name="note"]');
    await act(async () => {
        note.value = "Keep this review draft";
        note.dispatchEvent(new Event("input", { bubbles: true }));
        element<HTMLElement>(review, '[role="checkbox"]').click();
    });
    const trigger = button(review, "Create a rule for similar payments");
    await act(async () => trigger.click());
    const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"]');
    expect(dialogs.length).toBe(2);
    const rule = dialogs[1];
    const form = new FormData(element<HTMLFormElement>(rule, "form"));
    expect(form.get("name")).toBe("UsenetBlock payments");
    expect(form.get("pattern")).toBe("UsenetBlock");
    expect(form.get("category")).toBe("Entertainment");
    expect(form.get("direction")).toBe("expense");
    expect(form.get("transfer")).toBe("on");
    await act(async () =>
        element<HTMLButtonElement>(
            rule,
            '[aria-label="Add condition after 1"]',
        ).click(),
    );
    const secondPhrase = element<HTMLInputElement>(
        rule,
        'input[aria-label="Condition 2"]',
    );
    await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set;
        if (!setter) throw new Error("Missing input value setter");
        setter.call(secondPhrase, "PAYPAL");
        secondPhrase.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await submit(rule);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({
        action: "rule.save",
        rule: expect.objectContaining({
            pattern: "UsenetBlock",
            conditions: [["UsenetBlock", "PAYPAL"]],
            category: "Entertainment",
            direction: "expense",
            isTransfer: true,
            enabled: true,
        }),
    });
    expect(review.isConnected).toBe(true);
    expect(note.value).toBe("Keep this review draft");
    expect(
        new FormData(element<HTMLFormElement>(review, "form")).get("category"),
    ).toBe("Entertainment");
    await submit(review);
    await act(async () => {
        await vi.waitFor(() => expect(location.pathname).toBe("/transactions"));
    });
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(
        expect.objectContaining({
            action: "annotate",
            category: "Entertainment",
            note: "Keep this review draft",
            isTransfer: true,
        }),
    );
});

it("Escape dismisses only the nested rule and returns focus to its trigger", async () => {
    const review = await open();
    const trigger = button(review, "Create a rule for similar payments");
    await act(async () => trigger.click());
    await act(async () =>
        document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        ),
    );
    expect(review.hasAttribute("data-open")).toBe(true);
    expect(document.querySelector("[data-nested][data-open]")).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
});

it("keeps failed rule saves open and reuses the request ID on retry", async () => {
    save.mockRejectedValueOnce(new Error("Please try again"));
    const review = await open();
    await act(async () =>
        button(review, "Create a rule for similar payments").click(),
    );
    const rule = element<HTMLElement>(document, '[data-nested][role="dialog"]');
    await submit(rule);
    expect(rule.textContent).toContain("Please try again");
    expect(review.hasAttribute("data-open")).toBe(true);
    await submit(rule);
    expect(save.mock.calls[1][0].rule.id).toBe(save.mock.calls[0][0].rule.id);
    expect(
        save.mock.calls.every(([command]) => command.action === "rule.save"),
    ).toBe(true);
});

it("requires a catalogue selection for a legacy category and disables saving when no categories exist", async () => {
    const review = await open({
        ...transaction,
        category: "Old custom category",
    });
    expect(review.textContent).toContain("Choose a shared category");
    expect(button(review, "Save").disabled).toBe(true);
    await choose(review, "Entertainment");
    expect(button(review, "Save").disabled).toBe(false);
    await act(async () => {
        const changed = new Promise((resolve) =>
            window.addEventListener("popstate", resolve, { once: true }),
        );
        button(review, "Cancel").click();
        await changed;
    });
    await act(async () =>
        root.render(
            <ReviewTransaction
                key="empty"
                transaction={transaction}
                categories={[]}
            />,
        ),
    );
    await act(async () =>
        element<HTMLButtonElement>(
            container,
            '[data-slot="dialog-trigger"]',
        ).click(),
    );
    const empty = element<HTMLElement>(document, '[role="dialog"][data-open]');
    expect(empty.textContent).toContain("Categories are currently unavailable");
    expect(button(empty, "Save").disabled).toBe(true);
});

it("preserves exact provider category names when reviewing or creating a rule", async () => {
    const name = " Padded live category ";
    const review = await open({ ...transaction, category: name }, [
        { ...categories[0], name },
    ]);
    expect(button(review, "Save").disabled).toBe(false);
    await act(async () =>
        button(review, "Create a rule for similar payments").click(),
    );
    const rule = element<HTMLElement>(document, '[data-nested][role="dialog"]');
    expect(button(rule, "Save").disabled).toBe(false);
    await submit(rule);
    expect(save).toHaveBeenLastCalledWith({
        action: "rule.save",
        rule: expect.objectContaining({ category: name }),
    });
    await submit(review);
    expect(save).toHaveBeenLastCalledWith(
        expect.objectContaining({ action: "annotate", category: name }),
    );
});

it("keeps a saved review editable without offering its retired label to new rules", async () => {
    const category = "Retired category";
    const review = await open(
        { ...transaction, categorisedBy: "you", category },
        [],
    );
    expect(button(review, "Save").disabled).toBe(false);
    expect(review.textContent).toContain(
        "no longer available for new assignments",
    );
    await act(async () =>
        button(review, "Create a rule for similar payments").click(),
    );
    const rule = element<HTMLElement>(document, '[data-nested][role="dialog"]');
    expect(button(rule, "Save").disabled).toBe(true);
    await act(async () => button(rule, "Cancel").click());
    await submit(review);
    expect(save).toHaveBeenLastCalledWith(
        expect.objectContaining({ action: "annotate", category }),
    );
});

it("keeps an existing rule editable after its category leaves the catalogue", async () => {
    const category = "Retired category";
    await act(async () =>
        root.render(
            <RuleDialog
                categories={[]}
                rule={{
                    id: "rule",
                    name: "Saved rule",
                    pattern: "Acme",
                    category,
                    direction: "expense",
                    isTransfer: false,
                    enabled: true,
                }}
            />,
        ),
    );
    await act(async () =>
        element<HTMLButtonElement>(
            container,
            '[data-slot="dialog-trigger"]',
        ).click(),
    );
    const rule = element<HTMLElement>(document, '[role="dialog"]');
    expect(button(rule, "Save").disabled).toBe(false);
    await submit(rule);
    expect(save).toHaveBeenLastCalledWith({
        action: "rule.save",
        rule: expect.objectContaining({ category }),
    });
});
