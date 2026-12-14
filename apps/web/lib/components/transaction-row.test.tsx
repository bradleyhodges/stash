import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { OverviewRecentTransactionsRow } from "../../app/components/wealth/overview/recent-transactions/row";
import { TransactionRow } from "../../app/components/wealth/transactions/table/row";
import type { Transaction } from "../transactions/types";

vi.mock("@/lib/transactions/client", () => ({
    useTransactionCommand: () => vi.fn(),
}));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("../../app/components/wealth/shared/bank-logo", () => ({
    BankLogo: ({ src }: { src?: string | null }) => (
        <span data-bank-logo={src ?? "fallback"} />
    ),
}));

const transaction: Transaction = {
    anchorId: `transaction-${"a".repeat(43)}`,
    id: "txn_01M4QMYT73B7FANB0FQAXJ2601",
    connectionId: "connection_01M4QMYT73B7FANB0FQAXJ2601",
    accountId: "account_01M4QMYT73B7FANB0FQAXJ2601",
    accountName: "Everyday",
    date: "2026-10-10",
    description: "- pending - Store -",
    merchant: "",
    merchantId: null,
    amount: -8.99,
    currency: "AUD",
    status: "pending",
    category: "Everything Else",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
};
let root: Root, container: HTMLDivElement;
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
async function render(row = transaction) {
    await act(async () =>
        root.render(<TransactionRow transaction={row} categories={[]} />),
    );
    const element = container.firstElementChild;
    if (!element) throw new Error("Missing transaction row");

    return element;
}
it("retains pending labels and puts debits and credits in their original columns", async () => {
    let row = await render();
    expect(row.children[0].textContent).toBe("—");
    expect(row.children[1].textContent).toBe("StorePending");
    expect(row.children[4].textContent).toBe("-$8.99");
    expect(row.children[5].textContent).toBe("");
    row = await render({ ...transaction, status: "posted", amount: 25 });
    expect(row.children[0].textContent).toContain("2026");
    expect(row.children[4].textContent).toBe("");
    expect(row.children[5].textContent).toBe("$25.00");
});
it("keeps unknown amounts unavailable instead of displaying zero", async () => {
    const row = await render({ ...transaction, amount: null });
    expect(row.children[5].textContent).toBe("Not available");
    expect(row.textContent).not.toContain("$0.00");
});

it("opens merchant details from both the logo and name while retaining the budget link", async () => {
    const row = await render({
        ...transaction,
        status: "posted",
        merchant: "Example Store",
        merchantDetails: {
            brand: "Example Store",
            domain: "example.com",
            abn: "12345678901",
            entity: null,
            description: null,
            help: "https://example.com/help",
            phone: null,
        },
        presentation: {
            kind: "bill",
            label: "Payment for groceries",
            logo: null,
            link: {
                prefix: "Payment for",
                name: "Groceries",
                href: "/budget/budget_01M4QMYT73B7FANB0FQAXJ2601",
            },
        },
    });
    const triggers = row.querySelectorAll<HTMLButtonElement>(
        '[aria-label="About Example Store"]',
    );
    expect(triggers.length).toBe(2);
    for (const trigger of triggers) {
        await act(async () => trigger.click());
        const dialog = document.querySelector('[role="dialog"]');
        expect(dialog?.textContent).toContain("12345678901");
        expect(dialog?.querySelector("a")?.href).toBe("https://example.com/");
        const done = Array.from(dialog?.querySelectorAll("button") ?? []).find(
            (button) => button.textContent === "Done",
        );
        await act(async () => done?.click());
        expect(document.querySelector('[role="dialog"]')).toBeNull();
    }
    expect(row.querySelector("a")?.getAttribute("href")).toBe(
        "/budget/budget_01M4QMYT73B7FANB0FQAXJ2601",
    );
});
it("links the account nickname to its loaded row and uses the shared bank logo", async () => {
    const row = await render({
        ...transaction,
        accountName: "Credit Card",
        accountLogo: "https://www.westpac.com.au/logo.png",
    });
    const account = row.children[2].querySelector("a");
    expect(account?.getAttribute("href")).toBe(
        `/accounts#account-${transaction.accountId}`,
    );
    expect(account?.textContent).toBe("Credit Card");
    expect(
        account
            ?.querySelector("[data-bank-logo]")
            ?.getAttribute("data-bank-logo"),
    ).toBe("https://www.westpac.com.au/logo.png");
});
it("indents incoming transfers beside their receiving bank without losing the date or review action", async () => {
    const row = await render({
        ...transaction,
        status: "posted",
        amount: 860.72,
        accountLogo: "https://www.anz.com/logo.png",
        transfer: {
            direction: "incoming",
            counterpartId: "txn_01M4QMYT73B7FANB0FQAXJ2602",
        },
    });
    const date = row.children[0].querySelector("time");
    expect(date?.classList.contains("sr-only")).toBe(true);
    expect(date?.getAttribute("dateTime")).toBe("2026-10-10");
    expect(
        row.children[1].querySelector("[data-transfer-arrow]"),
    ).not.toBeNull();
    expect(
        row.children[1]
            .querySelector("[data-bank-logo]")
            ?.getAttribute("data-bank-logo"),
    ).toBe("https://www.anz.com/logo.png");
    expect(row.children[3].textContent).toBe("Transfer");
    expect(row.children[5].textContent).toBe("$860.72");
    expect(row.children[6].querySelector("a,button")).not.toBeNull();
});
it("keeps linked sources, exact descriptions and the supplied transaction anchor", async () => {
    const source: Transaction = {
        ...transaction,
        isTransfer: true,
        presentation: {
            kind: "transfer",
            label: "Transfer from Savings",
            logo: null,
            link: {
                prefix: "Transfer from",
                name: "Savings",
                href: "/accounts#account-savings",
            },
        },
    };
    const row = await render(source);
    expect(row.id).toBe(source.anchorId);
    expect(row.querySelector("a")?.getAttribute("href")).toBe(
        "/accounts#account-savings",
    );
    expect(row.querySelector("a")?.parentElement?.title).toBe(
        transaction.description,
    );
    expect(row.children[3].textContent).toBe("Transfer");
    const next = await render({
        ...source,
        accountId: "account_01M4QMYT73B7FANB0FQAXJ2602",
        anchorId: `transaction-${"b".repeat(43)}`,
    });
    expect(next.id).toBe(`transaction-${"b".repeat(43)}`);
});

it("uses the same anchor in recent activity and permits rows without a server anchor", async () => {
    await act(async () =>
        root.render(
            <OverviewRecentTransactionsRow transaction={transaction} />,
        ),
    );
    const row = container.firstElementChild;
    expect(row?.id).toBe(transaction.anchorId);

    const { anchorId, ...older } = transaction;
    expect(anchorId).toBeDefined();
    expect((await render(older)).hasAttribute("id")).toBe(false);
});
