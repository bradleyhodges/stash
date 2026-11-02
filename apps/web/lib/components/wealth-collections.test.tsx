import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { HistoryPage } from "../../app/components/wealth/history/history-page";
import { InvestmentsPage } from "../../app/components/wealth/investments/investments-page";
import { LiabilitiesPage } from "../../app/components/wealth/liabilities/liabilities-page";
import { PaymentDialog } from "../../app/components/wealth/liabilities/payment-dialog";
import { SuperPage } from "../../app/components/wealth/super/super-page";
import type { Liability, WealthCollection, WealthState } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
const mocks = vi.hoisted(() => ({
    query: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
}));
vi.mock("@/lib/wealth/client", () => ({
    useWealth: mocks.query,
    useWealthCommand: () => mocks.save,
}));
vi.mock("@/lib/wealth/use-liability-performance", () => ({
    useLiabilityPerformance: () => ({ data: undefined, isPending: true }),
}));

const loan: Liability = {
    id: "liability_01M4QMYT73B7FANB0FQAXJ2601",
    name: "Home loan",
    type: "mortgage",
    currency: "AUD",
    startBalance: 10000,
    currentBalance: 5000,
    effectiveBalance: null,
    minimumPayment: 100,
    frequency: "week",
    interestRate: 6,
    linkedAccountId: "account_01M4QMYT73B7FANB0FQAXJ2601",
    balanceSource: "bank",
    bankObservedAt: null,
    bankFreshness: null,
};
const collections: WealthCollection[] = [
    "assets",
    "liabilities",
    "accounts",
    "budgets",
    "holdings",
    "trades",
    "dividends",
    "superAccounts",
    "superContributions",
    "goals",
    "snapshots",
    "liabilityPayments",
    "valuations",
];

function data(page = 1) {
    const pagination = Object.fromEntries(
        collections.map((key) => [
            key,
            {
                page,
                total: 2,
                limit: 1,
                hasMore: page === 1,
            },
        ]),
    ) as WealthState["pagination"];

    return {
        reportingCurrency: "AUD",
        pagination,
        summary: {
            assets: 1000,
            liabilities: 5000,
            super: 5000,
            netWorth: 1000,
            investable: 200,
            excludedCurrencies: [],
            incomplete: true,
            missingBalances: 1,
        },
        accounts: [
            {
                id: "account_01M4QMYT73B7FANB0FQAXJ2601",
                name: "Lender account",
                currency: "AUD",
                type: "loan",
                number: null,
                balance: null,
                institution: "Lender",
                freshness: null,
                observedAt: null,
            },
        ],
        liabilities: [loan],
        holdings: [
            {
                id: "holding_01M4QMYT73B7FANB0FQAXJ2601",
                symbol: "ASX:TEST",
                name: "Australian fund",
                type: "etf",
                currency: "AUD",
                units: 2,
                currentPrice: 100,
                priceDate: "2026-10-01",
            },
            {
                id: "holding_01M4QMYT73B7FANB0FQAXJ2602",
                symbol: "US:TEST",
                name: "US fund",
                type: "etf",
                currency: "USD",
                units: 3,
                currentPrice: 300,
                priceDate: null,
            },
        ],
        trades: [
            {
                id: "trade_01M4QMYT73B7FANB0FQAXJ2601",
                holdingId: "holding_01M4QMYT73B7FANB0FQAXJ2601",
                holdingName: "Australian fund",
                currency: "AUD",
                side: "buy",
                units: 2,
                price: 100,
                fees: 5,
                date: "2026-10-01",
            },
        ],
        dividends: [
            {
                id: "dividend_01M4QMYT73B7FANB0FQAXJ2601",
                holdingId: "holding_01M4QMYT73B7FANB0FQAXJ2601",
                holdingName: "Australian fund",
                currency: "AUD",
                amount: 100,
                withheld: 20,
                franking: 15,
                date: "2026-10-01",
            },
        ],
        superAccounts: [
            {
                id: "super_01M4QMYT73B7FANB0FQAXJ2601",
                name: "Retirement fund",
                currency: "AUD",
                balance: 5000,
                balanceDate: "2026-10-01",
            },
        ],
        superContributions: [
            {
                id: "contribution_01M4QMYT73B7FANB0FQAXJ2601",
                accountId: "super_01M4QMYT73B7FANB0FQAXJ2601",
                accountName: "Retirement fund",
                currency: "AUD",
                type: "employer",
                amount: 100,
                tax: 15,
                date: "2026-10-01",
            },
        ],
        snapshots: [
            {
                id: "snapshot_01M4QMYT73B7FANB0FQAXJ2601",
                currency: "AUD",
                assets: 1000,
                liabilities: 200,
                super: 500,
                date: "2026-10-01",
                incomplete: true,
                excludedCurrencies: ["USD"],
            },
        ],
        valuations: [
            {
                id: "valuation_01M4QMYT73B7FANB0FQAXJ2601",
                assetId: "property_01M4QMYT73B7FANB0FQAXJ2601",
                assetName: "Investment property",
                currency: "USD",
                kind: "property",
                value: 2500,
                date: "2026-10-01",
            },
        ],
        liabilityPayments: [
            {
                id: "payment_01M4QMYT73B7FANB0FQAXJ2601",
                liabilityId: "liability_01M4QMYT73B7FANB0FQAXJ2601",
                liabilityName: "Home loan",
                currency: "AUD",
                principal: 100,
                interest: 10,
                fees: 5,
                date: "2026-10-01",
            },
        ],
    } satisfies Pick<
        WealthState,
        | "reportingCurrency"
        | "pagination"
        | "summary"
        | "accounts"
        | "liabilities"
        | "holdings"
        | "trades"
        | "dividends"
        | "superAccounts"
        | "superContributions"
        | "snapshots"
        | "valuations"
        | "liabilityPayments"
    >;
}

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});
beforeEach(() => {
    vi.clearAllMocks();
    mocks.save.mockResolvedValue(undefined);
    mocks.query.mockImplementation((page = 1) => ({
        data: data(page),
        error: null,
        isFetching: false,
        refetch: mocks.refetch,
    }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
async function render(node: ReactNode) {
    await act(async () => root.render(node));
}
function button(text: string) {
    const found = Array.from(
        container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((element) => element.textContent?.trim() === text);
    if (!found) throw new Error(`Missing button: ${text}`);

    return found;
}
describe("wealth collection page boundaries", () => {
    it.each([
        [
            InvestmentsPage,
            "Dividends & distributions",
            "View your holdings",
            "Holdings",
        ],
        [SuperPage, "Contributions", "View your super accounts", "Accounts"],
    ] as const)(
        "returns from empty history to its source records (%s)",
        async (Page, historyTab, action, sourceTab) => {
            window.history.replaceState(null, "", "/");
            mocks.query.mockReturnValue({
                data: { ...data(), dividends: [], superContributions: [] },
                error: null,
                isFetching: false,
                refetch: mocks.refetch,
            });
            await render(<Page />);
            await act(async () => button(historyTab).click());
            await act(async () => button(action).click());
            expect(button(sourceTab).getAttribute("aria-selected")).toBe(
                "true",
            );
        },
    );

    it.each([
        ["Investments", InvestmentsPage],
        ["Liabilities", LiabilitiesPage],
        ["Superannuation", SuperPage],
        ["History", HistoryPage],
    ] as const)(
        "keeps the %s server heading while one query loads or retries",
        async (title, Page) => {
            mocks.query.mockReturnValue({
                data: undefined,
                error: new Error("Try again later"),
                isFetching: false,
                refetch: mocks.refetch,
            });
            await render(<Page />);
            expect(container.querySelector("h1")?.textContent).toBe(title);
            expect(mocks.query).toHaveBeenCalledTimes(1);
            await act(async () => button("Try again").click());
            expect(mocks.refetch).toHaveBeenCalledTimes(1);
        },
    );

    it("keeps portfolio totals in AUD and distribution withholding separate from franking", async () => {
        await render(<InvestmentsPage />);
        expect(mocks.query).toHaveBeenCalledTimes(1);
        expect(container.querySelector("dl dd")?.textContent).toBe("$200.00");
        expect(container.textContent).toContain("Not recorded");
        await act(async () => button("Next").click());
        expect(mocks.query).toHaveBeenLastCalledWith(2, "investments");
        await act(async () => button("Dividends & distributions").click());
        expect(mocks.query).toHaveBeenLastCalledWith(1, "investments");
        const list = container.querySelector(
            '[aria-label="Distribution history"]',
        );
        if (!list) throw new Error("Distribution list missing");
        expect(
            [...list.querySelectorAll("dd")]
                .map((cell) => cell.textContent?.trim())
                .slice(-4),
        ).toEqual(["$100.00", "$20.00", "$15.00", "$80.00"]);
    });

    it("shares liability data with the add action and leaves unavailable bank debt explicit", async () => {
        await render(<LiabilitiesPage />);
        expect(mocks.query).toHaveBeenCalledTimes(1);
        expect(button("Add liability")).toBeDefined();
        expect(container.textContent).toContain("Not available");
        expect(
            container.querySelector(
                'button[aria-label="Linked bank balance is unavailable."]',
            ),
        ).not.toBeNull();
        expect(container.querySelector(".xl\\:hidden")?.textContent).toBe(
            "Not available",
        );
        expect(
            container.querySelector(
                'a[href="/transactions?account=account_01M4QMYT73B7FANB0FQAXJ2601"]',
            ),
        ).not.toBeNull();
        expect(
            container.querySelector(
                '[aria-label="Record payment for Home loan"]',
            ),
        ).toBeNull();
        await act(async () => button("Next").click());
        expect(mocks.query).toHaveBeenLastCalledWith(2, "portfolio");
    });

    it("keeps statement super balances separate from contribution totals", async () => {
        await render(<SuperPage />);
        expect(mocks.query).toHaveBeenCalledTimes(1);
        expect(container.querySelector("dl dd")?.textContent).toBe("$5,000.00");
        await act(async () => button("Next").click());
        expect(mocks.query).toHaveBeenLastCalledWith(2, "super");
        await act(async () => button("Contributions").click());
        expect(mocks.query).toHaveBeenLastCalledWith(1, "super");
        const list = container.querySelector(
            '[aria-label="Contribution history"]',
        );
        if (!list) throw new Error("Contribution list missing");
        expect(
            [...list.querySelectorAll("dd")]
                .map((cell) => cell.textContent?.trim())
                .slice(-3),
        ).toEqual(["$100.00", "$15.00", "$85.00"]);
        await act(async () => button("Next").click());
        expect(mocks.query).toHaveBeenLastCalledWith(2, "super");
        expect(
            container.querySelector('[aria-label="Pagination"]')?.textContent,
        ).toContain("Page 2");
    });

    it("retains incomplete snapshots and resets history pagination when changing collections", async () => {
        await render(<HistoryPage />);
        expect(mocks.query).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("$1,300.00");
        expect(container.textContent).toContain(
            "Incomplete balances · Excludes USD",
        );
        await act(async () => button("Next").click());
        expect(mocks.query).toHaveBeenLastCalledWith(2, "history");
        await act(async () => button("Asset values").click());
        expect(mocks.query).toHaveBeenLastCalledWith(1, "history");
        expect(container.textContent).toMatch(/(?:USD\s|US\$)2,500\.00/);
        await act(async () => button("Repayments").click());
        expect(container.textContent).toContain("$115.00");
        expect(container.textContent).toContain(
            "Principal 100 · Interest 10 · Fees 5",
        );
    });

    it("preserves repayment amounts and the request identity when retrying a failed save", async () => {
        mocks.save.mockRejectedValueOnce(new Error("Connection interrupted"));
        await render(
            <PaymentDialog
                loan={{
                    ...loan,
                    balanceSource: "manual",
                    effectiveBalance: 5000,
                }}
            />,
        );
        const trigger = container.querySelector<HTMLButtonElement>(
            'button[aria-label="Record payment for Home loan"]',
        );
        if (!trigger) throw new Error("Repayment action missing");
        await act(async () => trigger.click());
        const form = document.querySelector<HTMLFormElement>(
            '[role="dialog"] form',
        );
        if (!form) throw new Error("Repayment form missing");
        for (const [name, value] of Object.entries({
            principal: "100",
            interest: "10",
            fees: "5",
        })) {
            const input = form.querySelector<HTMLInputElement>(
                `input[name="${name}"]`,
            );
            if (!input) throw new Error(`Missing input: ${name}`);
            input.value = value;
        }
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(document.querySelector('[role="alert"]')?.textContent).toBe(
            "Connection interrupted",
        );
        const command = mocks.save.mock.calls[0][0];
        expect(command).toMatchObject({
            action: "liability.payment",
            id: "liability_01M4QMYT73B7FANB0FQAXJ2601",
            principal: 100,
            interest: 10,
            fees: 5,
        });
        expect(command.requestId).toMatch(/^[\da-f-]{36}$/);
        await act(async () =>
            form.dispatchEvent(
                new Event("submit", { bubbles: true, cancelable: true }),
            ),
        );
        expect(mocks.save.mock.calls[1][0]).toEqual(command);
    });
});
