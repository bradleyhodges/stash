import { paydayPlan } from "@repo/database/budget/allocations";
import { paydaySourceOptions } from "@repo/database/budget/payday-options";
import { readBudgetPlan } from "@repo/database/budget/read";
import { readReportingCurrency } from "@repo/database/instance-config/currency";
import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { wealthStateSchema } from "@repo/shared/wealth/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Bill matching uses its own transaction; currency selection does not alter its projection.
vi.mock("@repo/database/budget-matching/read", () => ({
    readBillMatchingProjection: async () => ({
        statuses: new Map(),
        automaticPaymentDates: new Map(),
    }),
}));
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@repo/database/server", () => ({
    createDatabaseClient: mocks.client,
}));
const { readWealth } = await import("@repo/database/wealth/read");
const currencies = ["AUD", "NZD", "USD"] as const;
const id = (value: number) => value.toString().padStart(26, "0");

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("STASH_CURRENCY", undefined);
});
afterEach(async () => {
    vi.unstubAllEnvs();
    await closeNativeFixtures();
});

describe("effective reporting currency", () => {
    it.each(currencies)(
        "reads %s without fetching credentials",
        async (currency) => {
            const { db, calls } = await nativeTableFixture({
                instance_config: [{ singleton: true, currency }],
            });
            expect(await readReportingCurrency(db)).toBe(currency);
            expect(calls).toHaveLength(1);
            expect(calls[0].sql).toMatch(
                /^select currency from stash.instance_config where singleton/,
            );
        },
    );

    it("honours environment overrides without querying stored secrets or configuration", async () => {
        for (const currency of currencies) {
            vi.stubEnv("STASH_CURRENCY", currency);
            expect(await readReportingCurrency()).toBe(currency);
        }
        expect(mocks.client).not.toHaveBeenCalled();
    });

    it.each(["", "invalid", "AUD,NZD"])(
        "rejects invalid explicit override %j instead of using the stored default",
        async (currency) => {
            const { db, calls } = await nativeTableFixture();
            vi.stubEnv("STASH_CURRENCY", currency);
            await expect(readReportingCurrency(db)).rejects.toMatchObject({
                status: 503,
            });
            expect(calls).toHaveLength(0);
        },
    );

    it("fails clearly when configuration is absent and honours cancellation", async () => {
        const { db, calls } = await nativeTableFixture({ instance_config: [] });
        await expect(readReportingCurrency(db)).rejects.toThrow(
            "Default currency is unavailable",
        );
        vi.stubEnv("STASH_CURRENCY", "NZD");
        const aborted = AbortSignal.abort(new Error("request_cancelled"));
        await expect(readReportingCurrency(db, aborted)).rejects.toThrow(
            "request_cancelled",
        );
        expect(calls).toHaveLength(1);
    });
});

describe("mixed currency report reads", () => {
    it.each(currencies)(
        "keeps %s wealth totals and saved planning together",
        async (currency) => {
            const { db } = await nativeTableFixture({
                instance_config: [{ singleton: true, currency }],
                holding: currencies.map((code, index) => ({
                    id: id(index + 1),
                    user: "owner",
                    name: code,
                    symbol: code,
                    type: "share",
                    currency: code,
                    units: 2,
                    current_price: (index + 1) * 10,
                    price_date: "2026-11-01",
                })),
                wealth_planning: currencies.map((code, index) => ({
                    user: "owner",
                    currency: code,
                    annual_income: (index + 1) * 50000,
                    annual_expenses: 10000,
                    retirement_age: 65,
                    current_age: 40,
                    expected_return: 6,
                    inflation: 2,
                    withdrawal_rate: 4,
                    include_super: false,
                })),
            });
            mocks.client.mockResolvedValue(db);
            const state = wealthStateSchema.parse(
                await readWealth("owner", 1, 100, "planning"),
            );
            expect(state.reportingCurrency).toBe(currency);
            expect(state.planning.currency).toBe(currency);
            expect(state.planning.annualIncome).toBe(
                (currencies.indexOf(currency) + 1) * 50000,
            );
            expect(state.summary.netWorth).toBe(
                (currencies.indexOf(currency) + 1) * 20,
            );
            expect(state.summary.excludedCurrencies.sort()).toEqual(
                currencies.filter((code) => code !== currency).sort(),
            );
            expect(state.holdings).toHaveLength(3);
            const foreign = await readWealth("other", 1, 100, "planning");
            expect(foreign.summary.netWorth).toBe(0);
            expect(foreign.planning.currency).toBe(currency);
            expect(foreign.planning.annualIncome).toBe(0);
        },
    );

    it.each(currencies)(
        "keeps %s allocations and payday routing in the selected currency",
        async (currency) => {
            const { db } = await nativeTableFixture({
                instance_config: [{ singleton: true, currency }],
                budget: currencies.flatMap((code, index) => [
                    {
                        id: id(index * 10 + 1),
                        user: "owner",
                        deleted_at: null,
                        name: `${code} pay`,
                        direction: "income",
                        currency: code,
                        amount: 4000 + index * 1000,
                        frequency: "month",
                        next_due: "2026-11-01",
                        additional_dates: [],
                        excluded_dates: [],
                    },
                    {
                        id: id(index * 10 + 2),
                        user: "owner",
                        deleted_at: null,
                        name: `${code} bill`,
                        direction: "expense",
                        currency: code,
                        amount: 1000,
                        frequency: "month",
                        next_due: "2026-11-01",
                        additional_dates: [],
                        excluded_dates: [],
                    },
                ]),
                budget_allocation: currencies.map((code, index) => ({
                    id: id(index * 10 + 3),
                    user: "owner",
                    deleted_at: null,
                    currency: code,
                    name: `${code} savings`,
                    preset: "emergency_fund",
                    mode: "fixed",
                    amount: 200,
                    account_id: null,
                    goal_id: null,
                    enabled: true,
                })),
            });
            const plan = await readBudgetPlan("owner", "2026-11-02", db);
            expect(plan.currency).toBe(currency);
            expect(plan.monthlyIncome).toBe(
                4000 + currencies.indexOf(currency) * 1000,
            );
            expect(plan.monthlyExpenses).toBe(1000);
            expect(plan.monthlySavings).toBe(200);
            expect(
                plan.allocations.map((allocation) => allocation.currency),
            ).toEqual([currency]);
            expect(plan.entries).toHaveLength(6);
            const options = paydaySourceOptions(plan);
            expect(
                options
                    .filter((option) => option.value.startsWith("budget:"))
                    .map((option) => option.value),
            ).toEqual([`budget:${id(currencies.indexOf(currency) * 10 + 1)}`]);
            const payday = paydayPlan(plan, "all:month");
            expect(payday?.income.amount).toBe(plan.monthlyIncome);
            expect(payday?.required).toBe(1200);
        },
    );
});
