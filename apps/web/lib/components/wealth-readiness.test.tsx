import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
    act,
    cloneElement,
    isValidElement,
    type ReactNode,
    useEffect,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
    AccountsProvider,
    useAccounts,
} from "../../app/components/wealth/accounts/accounts-provider";
import { AssetValueSummary } from "../../app/components/wealth/assets/asset-card-summary";
import { AssetsPage } from "../../app/components/wealth/assets/assets-page";
import {
    AssetsProvider,
    useAssets,
} from "../../app/components/wealth/assets/assets-provider";
import { GoalsPage } from "../../app/components/wealth/goals/goals-page";
import { HistoryPage } from "../../app/components/wealth/history/history-page";
import { InvestmentsPage } from "../../app/components/wealth/investments/investments-page";
import { ArchiveLoan } from "../../app/components/wealth/liabilities/archive-loan";
import { LiabilitiesPage } from "../../app/components/wealth/liabilities/liabilities-page";
import {
    LiabilitiesProvider,
    useLiabilities,
} from "../../app/components/wealth/liabilities/liabilities-provider";
import { LoanDialog } from "../../app/components/wealth/liabilities/loan-dialog";
import { SuperPage } from "../../app/components/wealth/super/super-page";
import {
    DEFAULT_PLANNING_SETTINGS,
    type Liability,
    type WealthState,
} from "../wealth/types";

const mocks = vi.hoisted(() => ({
    query: vi.fn(),
    plan: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
    retryPlan: vi.fn(),
}));
vi.mock("@/lib/wealth/client", () => ({
    useWealth: mocks.query,
    useWealthCommand: () => mocks.save,
}));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: mocks.plan,
    useBudgetPlanCommand: () => mocks.save,
}));
vi.mock("@/lib/wealth/use-liability-performance", () => ({
    useLiabilityPerformance: () => ({ data: undefined, isPending: true }),
}));
vi.mock("@/lib/wealth/property-cover-client", () => ({
    usePropertyCover: () => mocks.save,
}));
vi.mock("@/env", () => ({ env: {} }));

const loan: Liability = {
    id: "liability_01M4QMYT73B7FANB0FQAXJ2601",
    name: "Home loan",
    type: "mortgage",
    currency: "AUD",
    startBalance: 10000,
    currentBalance: 8000,
    effectiveBalance: 6000,
    interestRate: 6,
    minimumPayment: 100,
    frequency: "month",
    balanceSource: "bank",
    linkedAccountId: "account_01M4QMYT73B7FANB0FQAXJ2601",
    bankObservedAt: null,
    bankFreshness: null,
};
const collections = [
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
] as const;
function data(): WealthState {
    return {
        assets: ["property", "vehicle", "other"].map((kind) => ({
            id: `${kind === "other" ? "asset" : kind}_01M4QMYT73B7FANB0FQAXJ2601`,
            kind: kind as "property" | "vehicle" | "other",
            name: `Saved ${kind}`,
            currency: "AUD",
            currentValue: 1000,
            purchaseValue: 800,
            valuationDate: "2026-10-01",
            liabilityIds: [],
            isPrimaryResidence: false,
            other: { type: "other", quantityGrams: null },
            vehicle: {
                make: null,
                model: null,
                modelYear: null,
                buildYear: null,
                colour: null,
                vin: null,
                registrationNumber: null,
                registrationState: null,
                garagingState: null,
                averageAnnualKms: null,
                addedValueAccessories: null,
                condition: null,
                registrationBudgetId: null,
                insuranceBudgetId: null,
                servicingBudgetId: null,
                image: null,
            },
        })),
        accounts: [],
        budgets: [],
        trades: [],
        dividends: [],
        superContributions: [],
        liabilityPayments: [],
        valuations: [],
        liabilities: [loan],
        holdings: [
            {
                id: "holding_01M4QMYT73B7FANB0FQAXJ2601",
                name: "Saved holding",
                symbol: "ASX:TEST",
                type: "etf",
                currency: "AUD",
                units: 10,
                currentPrice: 20,
                priceDate: "2026-10-01",
            },
        ],
        superAccounts: [
            {
                id: "super_01M4QMYT73B7FANB0FQAXJ2601",
                name: "Saved super",
                currency: "AUD",
                balance: 1000,
                balanceDate: "2026-10-01",
            },
        ],
        goals: [
            {
                id: "goal_01M4QMYT73B7FANB0FQAXJ2601",
                name: "Saved goal",
                currency: "AUD",
                targetAmount: 500,
                savedAmount: 100,
                targetDate: null,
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
                excludedCurrencies: [],
                incomplete: false,
            },
        ],
        planning: DEFAULT_PLANNING_SETTINGS,
        reportingCurrency: "AUD",
        summary: {
            assets: 3000,
            liabilities: 6000,
            super: 1000,
            netWorth: -2000,
            investable: 200,
            excludedCurrencies: [],
            incomplete: false,
            missingBalances: 0,
        },
        pagination: Object.fromEntries(
            collections.map((key) => [
                key,
                { page: 1, limit: 100, total: 1, hasMore: false },
            ]),
        ) as WealthState["pagination"],
    };
}
const plan = allocateBudget(
    composeBudgetPlan(
        { budgets: [], employments: [], rentals: [], liabilities: [] },
        "2026-10-18",
    ),
    [],
    [],
    [],
    [],
);
let root: Root, container: HTMLDivElement, cache: QueryClient;
beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/");
    mocks.query.mockReturnValue({
        data: data(),
        error: new Error("Connection interrupted"),
        isFetching: false,
        refetch: mocks.refetch,
    });
    mocks.plan.mockReturnValue({
        data: plan,
        error: null,
        isFetching: false,
        refetch: mocks.retryPlan,
    });
    cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
});
async function render(node: ReactNode) {
    await act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                {isValidElement(node) ? cloneElement(node) : node}
            </QueryClientProvider>,
        ),
    );
}
function button(text: string) {
    const found = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((item) => item.textContent?.trim() === text);
    if (!found) throw new Error(`Missing button: ${text}`);

    return found;
}

const collectionCommit = vi.fn();

/** Count committed collection renders while displaying the latest refresh state. */
const CollectionStatus = ({
    useCollection,
}: {
    useCollection: () => { query: { isFetching: boolean } };
}) => {
    const { query } = useCollection();
    useEffect(() => {
        collectionCommit();
    });

    return <span>{query.isFetching ? "Refreshing" : "Ready"}</span>;
};

it.each([
    [
        "accounts",
        useAccounts,
        (child: ReactNode) => <AccountsProvider>{child}</AccountsProvider>,
    ],
    [
        "assets",
        useAssets,
        (child: ReactNode) => (
            <AssetsProvider kind="other">{child}</AssetsProvider>
        ),
    ],
    [
        "liabilities",
        useLiabilities,
        (child: ReactNode) => (
            <LiabilitiesProvider>{child}</LiabilitiesProvider>
        ),
    ],
] as const)(
    "keeps %s consumers stable until displayed query state changes",
    async (_name, useCollection, wrap) => {
        const records = data();
        let isFetching = false;
        mocks.query.mockImplementation(() => ({
            data: records,
            error: null,
            isFetching,
            refetch: mocks.refetch,
        }));
        const reader = <CollectionStatus useCollection={useCollection} />;
        await render(wrap(reader));
        await render(wrap(reader));
        expect(collectionCommit).toHaveBeenCalledTimes(1);

        isFetching = true;
        await render(wrap(reader));
        expect(container.textContent).toBe("Refreshing");
        expect(collectionCommit).toHaveBeenCalledTimes(2);
    },
);

describe("Wealth refresh recovery", () => {
    it.each([
        [
            "property",
            <AssetsPage key="property" kind="property" />,
            "Saved property",
        ],
        [
            "vehicles",
            <AssetsPage key="vehicle" kind="vehicle" />,
            "Saved vehicle",
        ],
        ["assets", <AssetsPage key="other" kind="other" />, "Saved other"],
        ["liabilities", <LiabilitiesPage key="liabilities" />, "Home loan"],
        ["investments", <InvestmentsPage key="investments" />, "ASX:TEST"],
        ["super", <SuperPage key="super" />, "Saved super"],
        ["goals", <GoalsPage key="goals" />, "Saved goal"],
        ["history", <HistoryPage key="history" />, "$1,300.00"],
    ] as const)(
        "keeps %s records visible and offers a failed-refresh retry",
        async (_, node, retained) => {
            await render(node);
            expect(container.textContent).toContain(retained);
            expect(
                container.querySelector('[role="alert"]')?.textContent,
            ).toContain("Showing your last loaded information");
            await act(async () => button("Retry update").click());
            expect(mocks.refetch).toHaveBeenCalledOnce();
            mocks.query.mockReturnValue({
                data: data(),
                error: null,
                isFetching: false,
                refetch: mocks.refetch,
            });
            await render(node);
            expect(container.querySelector('[role="alert"]')).toBeNull();
            expect(container.textContent).toContain(retained);
        },
    );

    it("prevents duplicate refresh requests while a retry is running", async () => {
        mocks.query.mockReturnValue({
            data: data(),
            error: new Error("Offline"),
            isFetching: true,
            refetch: mocks.refetch,
        });
        await render(<SuperPage />);
        expect(button("Updating…").disabled).toBe(true);
        await act(async () => button("Updating…").click());
        expect(mocks.refetch).not.toHaveBeenCalled();
    });

    it("does not offer goal funding changes from a failed cached plan", async () => {
        mocks.query.mockReturnValue({
            data: data(),
            error: null,
            isFetching: false,
            refetch: mocks.refetch,
        });
        mocks.plan.mockReturnValue({
            data: plan,
            error: new Error("Plan unavailable"),
            isFetching: false,
            refetch: mocks.retryPlan,
        });
        await render(<GoalsPage />);
        expect(container.textContent).toContain("Saved goal");
        expect(container.textContent).toContain("Plan unavailable");
        expect(container.textContent).not.toContain(
            "Plan a regular contribution",
        );
        await act(async () => button("Retry budget plan").click());
        expect(mocks.retryPlan).toHaveBeenCalledOnce();
    });
});

describe("Liability archive confirmation", () => {
    it.each([
        [6000, "$6,000.00"],
        [null, "Not available"],
        [0, "$0.00"],
    ] as const)(
        "uses the effective balance %s instead of the old manual amount",
        async (balance, label) => {
            await render(
                <ArchiveLoan loan={{ ...loan, effectiveBalance: balance }} />,
            );
            const trigger = container.querySelector<HTMLButtonElement>(
                '[aria-label="Archive Home loan"]',
            );
            if (!trigger) throw new Error("Missing archive action");
            await act(async () => trigger.click());
            const dialog = document.querySelector('[role="dialog"]');
            expect(dialog?.textContent).toContain(
                `Remaining balance: ${label}`,
            );
            expect(dialog?.textContent).not.toContain("$8,000.00");
        },
    );
});

it("shows a value gain without an infinite percentage for a zero-cost asset", async () => {
    await render(
        <AssetValueSummary asset={{ ...data().assets[0], purchaseValue: 0 }} />,
    );
    expect(container.textContent).toContain("No purchase value");
    expect(container.textContent).toContain("+$1,000 since purchase");
    expect(container.textContent).not.toMatch(/∞|NaN|Infinity/);
});

it("preserves a foreign loan's currency when saving an edit", async () => {
    mocks.save.mockResolvedValue({ success: true });
    await render(
        <LoanDialog
            loan={{
                ...loan,
                currency: "USD",
                balanceSource: "manual",
                linkedAccountId: null,
                startDate: "2020-01-01",
            }}
            accounts={[]}
            initiallyOpen
            url={false}
        />,
    );
    const form = document.querySelector<HTMLFormElement>(
        '[role="dialog"] form',
    );
    if (!form) throw new Error("Missing loan form");
    expect(form.textContent).toMatch(/USD|US\$/);
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(mocks.save.mock.calls[0]?.[0]).toMatchObject({
        action: "liability.update",
        liability: { currency: "USD" },
    });
});

it("selects an account without an institution name and uses its currency for a new loan", async () => {
    mocks.save.mockResolvedValue({ success: true });
    await render(
        <LoanDialog
            accounts={[
                {
                    id: "account_01M4QMYT73B7FANB0FQAXJ2601",
                    name: "Foreign loan account",
                    currency: "USD",
                    type: "loan",
                    number: null,
                    balance: -6000,
                    institution: null,
                    freshness: "fresh",
                    observedAt: null,
                    loanTerms: {
                        startBalance: 10000,
                        startDate: "2020-01-01",
                        interestRate: 6,
                        minimumPayment: 100,
                        frequency: "month",
                        rateType: "VARIABLE",
                        repaymentType: "PRINCIPAL_AND_INTEREST",
                        observedAt: null,
                    },
                },
            ]}
            initiallyOpen
            url={false}
        />,
    );
    const label = [...document.querySelectorAll("label")].find(
        (item) => item.textContent === "Linked loan account",
    );
    const trigger = label?.htmlFor
        ? document.getElementById(label.htmlFor)
        : null;
    if (!trigger) throw new Error("Missing account selector");
    await act(async () => trigger.click());
    const option = [
        ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((item) => item.textContent === "Foreign loan account");
    if (!option) throw new Error("Missing account without an institution name");
    await act(async () => option.click());
    const form = document.querySelector<HTMLFormElement>(
        '[role="dialog"] form',
    );
    if (!form) throw new Error("Missing loan form");
    expect(form.textContent).toMatch(/USD|US\$/);
    await act(async () =>
        form.dispatchEvent(
            new Event("submit", { bubbles: true, cancelable: true }),
        ),
    );
    expect(mocks.save).toHaveBeenCalledOnce();
    expect(mocks.save.mock.calls[0]?.[0]).toMatchObject({
        action: "liability.create",
        liability: {
            currency: "USD",
            linkedAccountId: "account_01M4QMYT73B7FANB0FQAXJ2601",
            balanceSource: "bank",
        },
    });
});
