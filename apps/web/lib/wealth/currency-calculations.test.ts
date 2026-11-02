import { composeBudgetPlan } from "@repo/database/budget/compose";
import { aggregateCashFlow } from "@repo/database/transactions/cash-flow";
import { snapshotDetails } from "@repo/database/wealth/snapshot-details";
import { calculateWealthSummary } from "@repo/database/wealth/summary";
import type {
    BankAccount,
    Budget,
    Liability,
} from "@repo/database/wealth/types";
import { describe, expect, it } from "vitest";

import { budgetOverview, snapshotSeries } from "./presentation";

const now = new Date("2026-11-02T12:00:00Z");
const currencies = ["AUD", "NZD", "USD"] as const;

/** Current bank balances share the same fixture date as the portfolio valuation. */
const account = (
    id: string,
    currency: string,
    balance: number | null,
): BankAccount => ({
    id,
    currency,
    balance,
    name: id,
    type: "bank",
    number: null,
    institution: null,
    freshness: "fresh",
    observedAt: now.toISOString(),
});

describe.each(currencies)("%s financial calculations", (currency) => {
    const otherCurrency = currency === "AUD" ? "USD" : "AUD";

    it("totals only the reporting currency and counts linked debt once", () => {
        const liability: Liability = {
            id: "debt",
            name: "Credit card",
            currency,
            type: "credit",
            startBalance: 10,
            currentBalance: 10,
            effectiveBalance: 10,
            interestRate: 0,
            minimumPayment: 0,
            frequency: "month",
            linkedAccountId: "credit",
            balanceSource: "bank",
            bankFreshness: "fresh",
            bankObservedAt: now.toISOString(),
        };
        const portfolio = {
            accounts: [
                account("cash", currency, 0.1),
                account("savings", currency, 0.2),
                account("credit", currency, -10),
                account("unavailable-foreign", otherCurrency, null),
            ],
            assets: [],
            liabilities: [liability],
            holdings: [],
            superAccounts: [],
        };

        expect(calculateWealthSummary(portfolio, now, currency)).toMatchObject({
            assets: 0.3,
            liabilities: 10,
            netWorth: -9.7,
            excludedCurrencies: [otherCurrency],
            incomplete: false,
            missingBalances: 0,
        });
        expect(
            snapshotDetails(portfolio, currency).accounts.map(
                (item) => item.includedInTotals,
            ),
        ).toEqual([true, true, false, false]);

        portfolio.accounts[0].balance = null;
        expect(calculateWealthSummary(portfolio, now, currency)).toMatchObject({
            incomplete: true,
            missingBalances: 1,
        });
    });

    it("composes a budget without combining currencies or mutating its records", () => {
        const budgets: Budget[] = [
            {
                id: "00000000000000000000000001",
                name: "Income",
                currency,
                direction: "income",
                frequency: "month",
                amount: 500,
                nextDue: "2026-11-02",
            },
            {
                id: "00000000000000000000000002",
                name: "Bill",
                currency,
                direction: "expense",
                frequency: "year",
                amount: 120,
                nextDue: "2026-11-02",
            },
            {
                id: "00000000000000000000000003",
                name: "Overseas bill",
                currency: otherCurrency,
                direction: "expense",
                frequency: "month",
                amount: 999,
                nextDue: "2026-11-02",
            },
        ];
        const before = structuredClone(budgets);
        const plan = composeBudgetPlan(
            { budgets, employments: [], rentals: [], liabilities: [] },
            "2026-11-02",
            currency,
        );

        expect(plan).toMatchObject({
            currency,
            monthlyIncome: 500,
            monthlyExpenses: 10,
            monthlyAvailable: 490,
            excludedCurrencies: [otherCurrency],
            incomplete: false,
        });
        expect(plan.entries).toHaveLength(3);
        expect(budgetOverview(budgets, currency)).toMatchObject({
            income: 500,
            spending: 10,
            surplus: 490,
            excluded: 1,
        });
        expect(budgets).toEqual(before);
    });

    it("keeps historical trends within a single currency", () => {
        const snapshots = currencies.map((code, index) => ({
            id: code,
            currency: code,
            date: `2026-11-0${index + 1}`,
            assets: 100 + index,
            liabilities: 40,
            super: 20,
            incomplete: false,
            excludedCurrencies: [],
        }));
        const series = snapshotSeries(snapshots, "all", currency);
        expect(series).toHaveLength(1);
        expect(series[0].value).toBe(80 + currencies.indexOf(currency));
        expect(
            snapshotSeries(
                snapshots.map((row) => ({ ...row, incomplete: true })),
                "all",
                currency,
            ),
        ).toEqual([]);
    });

    it("labels cash flow in its selected currency while retaining exact cent arithmetic", () => {
        const flow = aggregateCashFlow(
            [
                {
                    cents: 10,
                    date: "2026-11-02",
                    category: "Income",
                    source: "employment",
                },
                {
                    cents: 20,
                    date: "2026-11-02",
                    category: "Income",
                    source: "employment",
                },
                {
                    cents: -15,
                    date: "2026-11-02",
                    category: "Food",
                    source: "other",
                },
            ],
            { from: "2026-11-01", to: "2026-11-03", account: "", search: "" },
            {
                transfers: 0,
                ignored: 0,
                unavailable: 0,
                excludedCurrencies: [otherCurrency],
                excludedCurrencyCount: 1,
                latestObservation: null,
            },
            currency,
        );

        expect(flow).toMatchObject({
            currency,
            inflow: 0.3,
            outflow: 0.15,
            net: 0.15,
            count: 3,
        });
        expect(flow.points[1]).toMatchObject({
            inflow: 0.3,
            outflow: 0.15,
            net: 0.15,
        });
    });
});
