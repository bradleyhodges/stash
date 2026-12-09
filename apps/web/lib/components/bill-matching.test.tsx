import {
    matchesBillConditions,
    transactionIdentity,
} from "@repo/database/budget-matching/matcher";
import type {
    BillConditions,
    BillMatchingRule,
    BillPaymentPrefill,
} from "@repo/shared/budget-matching/types";
import { recordLink } from "@repo/shared/records/links";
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
const destinationId = "account_01M4QMYT73B7FANB0FQAXJ2602";
const backupAccountId = "account_01M4QMYT73B7FANB0FQAXJ2603";
const trackedAccounts = [
    {
        id: charge.accountId,
        name: "Everyday",
        lastFour: "1111",
        institutionLogo: null,
    },
    {
        id: destinationId,
        name: "Home loan",
        lastFour: "2222",
        institutionLogo: null,
    },
    {
        id: backupAccountId,
        name: "Joint account",
        lastFour: "3333",
        institutionLogo: null,
    },
];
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
const prefill: BillPaymentPrefill = {
    amount: 88,
    merchant: "Telco",
    frequency: "month",
    nextDue: "2026-11-01",
};
let suggestedPrefill: BillPaymentPrefill;
let root: Root, container: HTMLDivElement, cache: QueryClient;
const selected = vi.fn();
const requests: string[] = [];
const commands: unknown[] = [];
const paymentReads: unknown[] = [];
let savedPayments: Transaction[];
let savedPaymentsError: boolean;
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
    savedPayments = [earlier];
    savedPaymentsError = false;
    paymentReads.length = 0;
    suggestedPrefill = prefill;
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
                const command = JSON.parse(String(init.body));
                if (command.action === "payments.read") {
                    paymentReads.push(command);

                    return savedPaymentsError
                        ? Response.json(
                              { error: "Saved payments could not be loaded" },
                              { status: 503 },
                          )
                        : Response.json({ transactions: savedPayments });
                }
                commands.push(command);

                return Response.json({
                    ...conditions,
                    prefill: suggestedPrefill,
                });
            }
            const url = new URL(input, "https://test.invalid");
            if (url.pathname === "/api/budget/matching")
                return Response.json({
                    accounts: trackedAccounts,
                    rules: [],
                    sourceIssues: {},
                });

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
    expect(document.querySelectorAll('[role="checkbox"]').length).toBe(2);
    expect(document.body.textContent).toContain("01/08/2026");
    expect(
        element('[aria-label="Select Telco on 1 Aug 2026"]').getAttribute(
            "aria-checked",
        ),
    ).toBe("true");
    expect(document.body.textContent).toContain("1 / 50 selected");
    await act(async () =>
        element<HTMLButtonElement>(
            '[aria-label="Select Telco on 1 Oct 2026"]',
        ).click(),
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
        element<HTMLButtonElement>(
            '[aria-label="Select Telco on 1 Sep 2026"]',
        ).click(),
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
    expect(selected.mock.calls[0][0]).toContainEqual(earlier);
});

it("lets a rule reopened from rules management remove all saved examples while preserving other conditions", async () => {
    const rule: BillMatchingRule = {
        ...conditions,
        id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
        sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Telco",
        enabled: true,
        seedTransactions: [transactionIdentity(earlier)],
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
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Edit matching rule").click());
    await act(async () => button("Prefill with past payments").click());
    await settle();
    expect(paymentReads).toEqual([
        { action: "payments.read", transactionIds: rule.seedTransactions },
    ]);
    await act(async () =>
        element<HTMLButtonElement>(
            '[aria-label="Select Telco on 1 Aug 2026"]',
        ).click(),
    );
    expect(button("Use selected payments").disabled).toBe(false);
    await act(async () => button("Use selected payments").click());
    expect(commands).toEqual([]);
    await act(async () => button("Save matching rule").click());
    expect(commands).toEqual([
        expect.objectContaining({
            action: "rule.save",
            rule: expect.objectContaining({
                merchantNames: ["Telco"],
                amount: 80,
                descriptionKeywords: ["telco", "monthly"],
                seedTransactions: [],
                intervalDays: null,
                intervalToleranceDays: 0,
            }),
        }),
    ]);
});

it("keeps unavailable saved payments removable instead of silently dropping them", async () => {
    savedPayments = [];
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
    expect(document.body.textContent).toContain("Payment unavailable");
    expect(document.body.textContent).toContain("1 / 50 selected");
    await act(async () =>
        element<HTMLButtonElement>(
            '[aria-label="Select unavailable payment 1"]',
        ).click(),
    );
    await act(async () => button("Use selected payments").click());
    expect(selected).toHaveBeenCalledWith([], null, []);
});

it("does not duplicate saved payments in search results and enforces the shared selection limit", async () => {
    savedPayments = Array.from({ length: 50 }, (_, index) => ({
        ...earlier,
        id: `saved-${index}`,
    }));
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillTransactionPicker
                    currency="AUD"
                    initialIdentities={savedPayments.map(transactionIdentity)}
                    onSelect={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Choose past payments").click());
    await settle();
    const priorCheckbox = element<HTMLButtonElement>(
        '[aria-label="Select Telco on 1 Aug 2026"]',
    );
    await act(async () => priorCheckbox.click());
    await act(async () =>
        element<HTMLButtonElement>(
            '[aria-label="Select Telco on 1 Oct 2026"]',
        ).click(),
    );
    expect(document.body.textContent).toContain("50 / 50 selected");
    expect(priorCheckbox.getAttribute("aria-disabled")).toBe("true");
});

it("shows a saved payment only once when it is also on the current search page", async () => {
    savedPayments = [charge];
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillTransactionPicker
                    currency="AUD"
                    initialIdentities={[transactionIdentity(charge)]}
                    onSelect={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Choose past payments").click());
    await settle();
    expect(
        document.querySelectorAll('[aria-label="Select Telco on 1 Oct 2026"]'),
    ).toHaveLength(1);
});

it("preserves extra initial payments until the user removes one and limits subsequent requests", async () => {
    const initial = Array.from({ length: 51 }, (_, index) => ({
        ...earlier,
        id: `legacy-payment-${index}`,
    }));
    savedPayments = initial.slice(1);
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillTransactionPicker
                    currency="AUD"
                    initial={initial}
                    onSelect={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Choose past payments").click());
    await settle();
    expect(document.body.textContent).toContain("51 / 50 selected");
    expect(document.body.textContent).toContain(
        "Deselect a payment to continue",
    );
    expect(button("Use selected payments").disabled).toBe(true);
    expect(paymentReads).toHaveLength(0);

    await act(async () =>
        element<HTMLButtonElement>(
            '[aria-label="Select Telco on 1 Aug 2026"]',
        ).click(),
    );
    await settle();
    expect(paymentReads).toHaveLength(1);
    expect(paymentReads[0]).toHaveProperty("transactionIds.length", 50);
    await act(async () => button("Use selected payments").click());
    expect(selected.mock.calls[0]?.[2]).toHaveLength(50);
});

it("shows a retry when saved payment lookup fails and preserves the selection", async () => {
    savedPaymentsError = true;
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
    expect(document.body.textContent).toContain(
        "Saved payments could not be loaded",
    );
    expect(document.body.textContent).toContain("1 / 50 selected");
    expect(document.body.textContent).not.toContain("Payment unavailable");
    savedPaymentsError = false;
    await act(async () => button("Retry selected payments").click());
    await settle();
    expect(
        element('[aria-label="Select Telco on 1 Aug 2026"]').getAttribute(
            "aria-checked",
        ),
    ).toBe("true");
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
    await act(async () => button("Set up automatic payment matching").click());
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

it("only offers the enabled control for a persisted rule", async () => {
    const rule: BillMatchingRule = {
        ...conditions,
        id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
        sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Telco",
        enabled: true,
        seedTransactions: [],
    };
    const renderRule = (isRulePersisted: boolean) =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillRuleDialog
                    key={String(isRulePersisted)}
                    rule={rule}
                    source={{
                        id: rule.sourceKey,
                        name: rule.name,
                        currency: rule.currency,
                    }}
                    isRulePersisted={isRulePersisted}
                />
            </QueryClientProvider>,
        );

    await act(async () => renderRule(false));
    await act(async () => button("Edit matching rule").click());
    expect(document.body.textContent).not.toContain("Enable this rule");

    await act(async () => button("Cancel").click());
    await act(async () => renderRule(true));
    await act(async () => button("Edit matching rule").click());
    expect(document.body.textContent).toContain("Enable this rule");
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
    await act(async () => button("Edit matching rule").click());
    await act(async () => button("Close").click());
    expect(document.querySelector('[role="dialog"][data-open]')).toBeNull();
    await act(async () => button("Edit matching rule").click());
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
    expect(selected).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Use past payment details?");
    await act(async () => button("Use rule only").click());
    expect(selected).toHaveBeenCalledOnce();
    expect(selected.mock.calls[0][1]).toBeUndefined();
    const saved = selected.mock.calls[0][0];
    expect(saved.name).toBe("Phone bill");
    expect(billMatchingRuleSchema.safeParse(saved).success).toBe(true);
    expect(saved).not.toHaveProperty("links");
    expect(saved.seedTransactions[0]).not.toHaveProperty("links");
});

async function openPrefillConfirmation() {
    const rule: BillMatchingRule = {
        ...conditions,
        id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
        sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Telco",
        enabled: true,
        seedTransactions: [
            transactionIdentity(charge),
            transactionIdentity(nextCharge),
            transactionIdentity(earlier),
        ],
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
                        amount: 75,
                        merchant: "Current payee",
                        frequency: "quarter",
                        nextDue: "2026-12-15",
                    }}
                    onApply={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Edit matching rule").click());
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(selected).not.toHaveBeenCalled();
    expect(commands).toEqual([
        { action: "suggest", transactionIds: rule.seedTransactions },
    ]);
    expect(document.body.textContent).toContain("3 selected payments");
    expect(document.body.textContent).toContain(
        "Average of all selected payments, plus 10%",
    );
}

it("shows current values and selects all available suggestions by default", async () => {
    await openPrefillConfirmation();
    const options = document.querySelectorAll('[role="checkbox"]');
    expect(options).toHaveLength(4);
    expect(
        Array.from(options).every(
            (node) => node.getAttribute("aria-checked") === "true",
        ),
    ).toBe(true);
    for (const value of [
        "$75.00",
        "Current payee",
        "Quarterly",
        "15 Dec 2026",
        "$88.00",
        "Telco",
        "Monthly",
        "1 Nov 2026",
    ])
        expect(document.body.textContent).toContain(value);
    await act(async () => button("Use selected details").click());
    expect(selected).toHaveBeenCalledOnce();
    expect(selected.mock.calls[0][1]).toEqual(prefill);
});

it("applies only checked suggestions", async () => {
    await openPrefillConfirmation();
    for (const label of ["Amount", "Payee", "Cadence"])
        await act(async () =>
            element<HTMLButtonElement>(
                `[role="checkbox"][aria-label="${label}"]`,
            ).click(),
        );
    await act(async () => button("Use selected details").click());
    expect(selected.mock.calls[0][1]).toEqual({ nextDue: prefill.nextDue });
});

it("can keep all current details and resets selections when reviewing again", async () => {
    await openPrefillConfirmation();
    await act(async () =>
        element<HTMLButtonElement>(
            '[role="checkbox"][aria-label="Amount"]',
        ).click(),
    );
    await act(async () => button("Back to matching").click());
    await act(async () => button("Use this rule").click());
    expect(
        element('[role="checkbox"][aria-label="Amount"]').getAttribute(
            "aria-checked",
        ),
    ).toBe("true");
    for (const checkbox of document.querySelectorAll<HTMLButtonElement>(
        '[role="checkbox"]',
    ))
        await act(async () => checkbox.click());
    await act(async () => button("Use selected details").click());
    expect(selected).toHaveBeenCalledOnce();
    expect(selected.mock.calls[0][1]).toBeUndefined();
});

it("offers an estimated date even without a standard cadence", async () => {
    suggestedPrefill = { ...prefill, frequency: null };
    await openPrefillConfirmation();
    expect(
        document.querySelector('[role="checkbox"][aria-label="Cadence"]'),
    ).toBeNull();
    expect(
        element('[role="checkbox"][aria-label="Next due"]').getAttribute(
            "aria-checked",
        ),
    ).toBe("true");
    expect(document.body.textContent).toContain("within 3 days of the average");
    await act(async () => button("Use selected details").click());
    expect(selected.mock.calls[0][1]).toEqual({
        amount: 88,
        merchant: "Telco",
        nextDue: prefill.nextDue,
    });
});

it("lets the user edit multiple merchant aliases without losing commas in a name", async () => {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillRuleDialog
                    source={{
                        id: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
                        name: "Shop",
                        merchant: "Acme",
                        currency: "AUD",
                    }}
                    onApply={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Set up automatic payment matching").click());
    await act(async () =>
        element<HTMLButtonElement>('button[aria-label="Remove Acme"]').click(),
    );
    await addMerchant("Acme, Ltd");
    await addMerchant("Acme Online");
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(selected.mock.calls[0][0]).toMatchObject({
        merchantName: null,
        merchantNames: ["Acme, Ltd", "Acme Online"],
    });
});

it.each([
    {
        merchantName: "UsenetNow / Frugal Usenet / Blocknews",
        merchantNames: [],
    },
    {
        merchantName: null,
        merchantNames: ["UsenetNow / Frugal Usenet / Blocknews"],
    },
])(
    "restores older merchant lists as individual editable chips",
    async (aliases) => {
        const rule: BillMatchingRule = {
            ...conditions,
            ...aliases,
            id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
            sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
            name: "Usenet",
            enabled: true,
            intervalDays: null,
            intervalToleranceDays: 0,
            seedTransactions: [],
        };

        await act(async () =>
            root.render(
                <QueryClientProvider client={cache}>
                    <BillRuleDialog rule={rule} onApply={selected} />
                </QueryClientProvider>,
            ),
        );
        await act(async () => button("Edit matching rule").click());

        element('button[aria-label="Remove UsenetNow"]');
        element('button[aria-label="Remove Frugal Usenet"]');
        element('button[aria-label="Remove Blocknews"]');
        await act(async () =>
            element<HTMLButtonElement>(
                'button[aria-label="Remove Frugal Usenet"]',
            ).click(),
        );
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );

        expect(selected.mock.calls[0][0]).toMatchObject({
            merchantName: null,
            merchantNames: ["UsenetNow", "Blocknews"],
        });
    },
);

async function addMerchant(name: string) {
    const field = element<HTMLInputElement>('input[name="matchingMerchant"]');
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, name);
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
        field.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "Enter",
                bubbles: true,
                cancelable: true,
            }),
        ),
    );
}

it.each([false, true])(
    "preserves only the selected merchant conditions when default removal is %s",
    async (removeDefault) => {
        const rule: BillMatchingRule = {
            ...conditions,
            id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
            sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
            name: "Carpe",
            merchantId: "merchant_01M4QMYT73B7FANB0FQAXJ2601",
            merchantName: null,
            merchantNames: [],
            enabled: true,
            intervalDays: null,
            intervalToleranceDays: 0,
            seedTransactions: [],
        };
        await act(async () =>
            root.render(
                <QueryClientProvider client={cache}>
                    <BillRuleDialog
                        rule={rule}
                        source={{
                            id: rule.sourceKey,
                            name: rule.name,
                            merchant: "Carpe",
                            currency: "AUD",
                        }}
                        onApply={selected}
                    />
                </QueryClientProvider>,
            ),
        );
        await act(async () => button("Edit matching rule").click());
        await addMerchant("Carpe Online");
        if (removeDefault) {
            await act(async () =>
                element<HTMLButtonElement>(
                    'button[aria-label="Remove Carpe"]',
                ).click(),
            );
            expect(
                document.querySelector('button[aria-label="Remove Carpe"]'),
            ).toBeNull();
        }
        expect(selected).not.toHaveBeenCalled();
        await act(async () =>
            element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(selected).toHaveBeenCalledOnce();
        const saved = selected.mock.calls[0][0];
        expect(saved).toMatchObject({
            merchantId: removeDefault
                ? null
                : "merchant_01M4QMYT73B7FANB0FQAXJ2601",
            merchantName: null,
            merchantNames: ["Carpe Online"],
        });
        expect(
            matchesBillConditions(saved, {
                ...charge,
                merchantId: "merchant_01M4QMYT73B7FANB0FQAXJ2601",
                merchant: "Carpe",
            }),
        ).toBe(!removeDefault);
        expect(
            matchesBillConditions(saved, {
                ...charge,
                merchantId: null,
                merchant: "Carpe",
            }),
        ).toBe(false);
        expect(
            matchesBillConditions(saved, {
                ...charge,
                merchantId: null,
                merchant: "Carpe Online",
            }),
        ).toBe(true);
        expect(billMatchingRuleSchema.safeParse(saved).success).toBe(true);
    },
);

it("keeps a phrase chip intact through draftRule and removes deleted keyword chips", async () => {
    const rule: BillMatchingRule = {
        ...conditions,
        id: "matching_rule_01M4QMYT73B7FANB0FQAXJ2601",
        sourceKey: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Telco",
        enabled: true,
        intervalDays: null,
        intervalToleranceDays: 0,
        seedTransactions: [],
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
    await act(async () => button("Edit matching rule").click());
    const field = element<HTMLInputElement>('input[name="matchingKeywords"]');
    const phrase = "public transport, WA";
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(field, phrase);
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
        field.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "Enter",
                bubbles: true,
                cancelable: true,
            }),
        );
    });
    expect(field.value).toBe("");
    expect(selected).not.toHaveBeenCalled();
    expect(
        Array.from(document.querySelectorAll("span")).some(
            (node) =>
                node.textContent === phrase && node.querySelector("button"),
        ),
    ).toBe(true);

    const removedChip = Array.from(document.querySelectorAll("span")).find(
        (node) => node.textContent === "telco" && node.querySelector("button"),
    );
    const remove = removedChip?.querySelector<HTMLButtonElement>("button");
    if (!remove) throw new Error("Missing remove button for telco keyword");
    await act(async () => remove.click());
    expect(selected).not.toHaveBeenCalled();
    expect(removedChip?.isConnected).toBe(false);
    await act(async () =>
        element<HTMLFormElement>('[role="dialog"] form').dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(selected).toHaveBeenCalledOnce();
    const saved = selected.mock.calls[0][0];
    expect(saved.descriptionKeywords).toEqual(["monthly", phrase]);
    expect(billMatchingRuleSchema.safeParse(saved).success).toBe(true);
});

it("saves and reopens both account lists and can turn a condition off", async () => {
    const source = {
        id: "budget:budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Home loan payment",
        currency: "AUD",
    };
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillRuleDialog source={source} onApply={selected} />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Set up automatic payment matching").click());
    await act(async () =>
        element<HTMLElement>('[id$="-transfersOnly"]').click(),
    );
    await act(async () =>
        element<HTMLElement>('[id$="-fromAccounts"]').click(),
    );
    await act(async () => element<HTMLElement>('[id$="-toAccounts"]').click());
    await settle();

    const paying = '[role="group"][aria-label="Paying accounts"]';
    const receiving = '[role="group"][aria-label="Receiving accounts"]';
    const fromEveryday = `${paying} input[id$="${charge.accountId}"]`;
    const fromJoint = `${paying} input[id$="${backupAccountId}"]`;
    const toLoan = `${receiving} input[id$="${destinationId}"]`;
    await act(async () => element<HTMLElement>(fromEveryday).click());
    await act(async () => element<HTMLElement>(fromJoint).click());
    await act(async () => element<HTMLElement>(toLoan).click());
    await act(async () => button("Use this rule").click());

    expect(selected).toHaveBeenCalledOnce();
    const saved = selected.mock.calls[0][0];
    expect(saved).toMatchObject({
        transfersOnly: true,
        fromAccountIds: [charge.accountId, backupAccountId],
        toAccountIds: [destinationId],
    });

    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <BillRuleDialog
                    key="edit"
                    source={source}
                    rule={saved}
                    onApply={selected}
                />
            </QueryClientProvider>,
        ),
    );
    await act(async () => button("Edit matching rule").click());
    await settle();
    for (const selector of [fromEveryday, fromJoint, toLoan])
        expect(element<HTMLInputElement>(selector).checked).toBe(true);

    await act(async () =>
        element<HTMLElement>('[id$="-fromAccounts"]').click(),
    );
    await act(async () => button("Use this rule").click());
    expect(selected).toHaveBeenCalledTimes(2);
    expect(selected.mock.calls[1][0].fromAccountIds).toBeUndefined();
    expect(selected.mock.calls[1][0].toAccountIds).toEqual([destinationId]);
});

vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test-client-id",
        instanceName: "Stash",
    }),
}));
