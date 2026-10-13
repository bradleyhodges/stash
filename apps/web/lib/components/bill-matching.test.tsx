import { transactionIdentity } from "@repo/database/budget-matching/matcher";
import type {
    BillConditions,
    BillMatchingRule,
} from "@repo/database/budget-matching/types";
import { recordLink } from "@repo/database/records/links";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { BillRuleDialog } from "../../app/components/wealth/matching/rule-dialog";
import { BillTransactionPicker } from "../../app/components/wealth/matching/transaction-picker";
import type { Transaction } from "../transactions/types";
import { billMatchingRuleSchema } from "../wealth/budget-schemas";

vi.mock("@/app/context/csrf-provider", () => ({
    useCsrf: () => ({ csrfToken: "fixture" }),
}));
vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));
const charge: Transaction = {
    id: "txn_01M4QMYT73B7FANB0FQAXJ2601",
    connectionId: "connection_01M4QMYT73B7FANB0FQAXJ2601",
    accountId: "account_01M4QMYT73B7FANB0FQAXJ2601",
    accountName: "Everyday",
    date: "2026-10-01",
    description: "TELCO MONTHLY",
    merchant: "Telco",
    merchantId: null,
    amount: -80,
    currency: "AUD",
    status: "posted",
    category: "Bills",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
};
const nextCharge = {
    ...charge,
    id: "txn_01M4QMYT73B7FANB0FQAXJ2602",
    date: "2026-09-01",
};
const earlier = {
    ...charge,
    id: "txn_01M4QMYT73B7FANB0FQAXJ2603",
    date: "2026-08-01",
};
const conditions: BillConditions = {
    currency: "AUD",
    merchantId: null,
    merchantName: "Telco",
    amount: 80,
    amountTolerance: 0,
    intervalDays: 30,
    intervalToleranceDays: 3,
    descriptionKeywords: ["telco", "monthly"],
};
let root: Root, container: HTMLDivElement, cache: QueryClient;
const selected = vi.fn();
const requests: string[] = [];
const commands: unknown[] = [];
function element<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing ${selector}`);
    return node;
}
function button(text: string) {
    const node = Array.from(
        document.querySelectorAll<HTMLButtonElement>("button"),
    ).find((node) => node.textContent === text);
    if (!node) throw new Error(`Missing ${text}`);
    return node;
}
async function settle() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
    });
}
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (media: string) => ({
            matches: false,
            media,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    requests.length = 0;
    commands.length = 0;
    selected.mockClear();
    cache = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string, init?: RequestInit) => {
            requests.push(input);
            if (init?.method === "POST") {
                commands.push(JSON.parse(String(init.body)));
                return Response.json(conditions);
            }
            const url = new URL(input, "https://test.invalid");
            const page = Number(url.searchParams.get("page"));
            const search = url.searchParams.get("search");
            const row = page === 2 || search ? nextCharge : charge;
            return Response.json({
                transactions: [
                    row,
                    { ...row, id: "pending", status: "pending" },
                    { ...row, id: "transfer", isTransfer: true },
                    { ...row, id: "foreign", currency: "USD" },
                ],
                page,
                limit: 1,
                total: search ? 1 : 2,
                rules: [],
                categories: [],
                accounts: [],
            });
        }),
    );
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    vi.unstubAllGlobals();
});

it("preserves saved examples and selections across pagination and filtered searches", async () => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillTransactionPicker
                    currency="AUD"
                    initialIdentities={[transactionIdentity(earlier)]}
                    onSelect={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Choose past payments").click());
    await settle();
    expect(document.querySelectorAll('[role="checkbox"]').length).toBe(1);
    expect(document.body.textContent).toContain("1 / 50 selected");
    await act(async () =>
        element<HTMLButtonElement>('[role="checkbox"]').click(),
    );
    await act(async () => button("Load more payments").click());
    await settle();
    expect(
        requests.some(
            (url) =>
                new URL(url, "https://test.invalid").searchParams.get(
                    "page",
                ) === "2",
        ),
    ).toBe(true);
    const field = element<HTMLInputElement>('input[name="paymentSearch"]');
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, "telco");
        field.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await settle();
    expect(
        requests.some(
            (url) =>
                new URL(url, "https://test.invalid").searchParams.get(
                    "search",
                ) === "telco",
        ),
    ).toBe(true);
    await act(async () =>
        element<HTMLButtonElement>('[role="checkbox"]').click(),
    );
    expect(document.body.textContent).toContain("3 / 50 selected");
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(commands).toEqual([
        {
            action: "suggest",
            transactionIds: [
                transactionIdentity(earlier),
                transactionIdentity(charge),
                transactionIdentity(nextCharge),
            ],
        },
    ]);
    expect(selected.mock.calls[0][2]).toEqual([
        transactionIdentity(earlier),
        transactionIdentity(charge),
        transactionIdentity(nextCharge),
    ]);
});

it("lets search-only picker changes dismiss normally without discarding a selection", async () => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillTransactionPicker currency="AUD" onSelect={selected} />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Choose past payments").click());
    await settle();
    const field = element<HTMLInputElement>('input[name="paymentSearch"]');
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, "telco");
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
        field.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "Escape",
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
    expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    expect(selected).not.toHaveBeenCalled();
});

it("offers non-AUD budget sources before choosing sample payments", async () => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillRuleDialog
                    sources={[
                        {
                            id: "budget:usd",
                            name: "US subscription",
                            currency: "USD",
                        },
                    ]}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Link payments automatically").click());
    await act(async () =>
        element<HTMLButtonElement>('[role="combobox"]').click(),
    );
    const option = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).find((node) => node.textContent?.includes("US subscription"));
    expect(option).toBeDefined();
    await act(async () => option?.click());
    expect(document.body.textContent).toContain("Only booked expenses in USD");
});

it("keeps an API rule pristine on open and saves edits without its navigation metadata", async () => {
    const rule: BillMatchingRule = {
        ...conditions,
        id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
        sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Telco",
        enabled: true,
        seedTransactions: [
            {
                ...transactionIdentity(charge),
                links: { account: recordLink("account", charge.accountId) },
            },
        ],
        links: {
            source: recordLink("budget", "budget_01M4QMYT73B7FANB0FQAXJ2601"),
        },
    };
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillRuleDialog
                    rule={rule}
                    source={{
                        id: rule.sourceKey,
                        name: rule.name,
                        currency: "AUD",
                    }}
                    onApply={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Edit matching").click());
    await act(async () => button("Close").click());
    expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    await act(async () => button("Edit matching").click());
    const field = element<HTMLInputElement>('input[name="matchingName"]');
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, "Phone bill");
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(selected).toHaveBeenCalledOnce();
    const saved = selected.mock.calls[0][0];
    expect(saved.name).toBe("Phone bill");
    expect(billMatchingRuleSchema.safeParse(saved).success).toBe(true);
    expect(saved).not.toHaveProperty("links");
    expect(saved.seedTransactions[0]).not.toHaveProperty("links");
});

vi.mock("@/env", () => ({
    env: { NEXT_PUBLIC_BRANDFETCH_CLIENT_ID: "test-client-id" },
}));
