import { recordLink } from "@repo/database/records/links";
import type { SupabaseClient } from "@repo/database/server";
import { wealthStateSchema } from "@repo/database/wealth/schemas";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: mocks.client,
}));
const { readWealth } = await import("@repo/database/wealth/read");
const testId = (value: number) => value.toString().padStart(26, "0");

function fixture(tables: Record<string, object[]>) {
    const owners: [string, string][] = [];
    const db = {
        from(table: string) {
            const result = {
                data: tables[table] ?? [],
                error: null,
                count: tables[table]?.length ?? 0,
            };
            const query = {
                select: () => query,
                eq: (field: string, value: string) => {
                    if (field === "user") owners.push([table, value]);
                    return query;
                },
                is: () => query,
                order: () => query,
                range: () => query,
                abortSignal: () => query,
                maybeSingle: () =>
                    Promise.resolve({
                        ...result,
                        data: result.data[0] ?? null,
                    }),
                // biome-ignore lint/suspicious/noThenProperty: Supabase queries are intentionally thenable.
                then: (resolve: (result: unknown) => unknown) =>
                    Promise.resolve(result).then(resolve),
            };
            return query;
        },
    } as unknown as SupabaseClient;
    mocks.client.mockResolvedValue(db);
    return owners;
}

describe("wealth read contract", () => {
    it("returns validated primary and activity links with real owner record IDs", async () => {
        const date = "2026-10-01";
        const owners = fixture({
            other_asset: [
                {
                    id: testId(1),
                    name: "Watch",
                    currency: "AUD",
                    purchase_value: 100,
                    current_value: 100,
                    valuation_date: date,
                    linked_liability: null,
                    deleted_at: null,
                },
            ],
            liability: [
                {
                    id: testId(2),
                    name: "Loan",
                    wealth_type: "personal",
                    currency: "AUD",
                    start_balance: 100,
                    current_balance: 100,
                    wealth_interest_rate: 1,
                    wealth_minimum_payment: 1,
                    wealth_frequency: "month",
                    next_payment_date: null,
                    linked_account: null,
                    balance_source: "manual",
                    deleted_at: null,
                },
            ],
            holding: [
                {
                    id: testId(3),
                    symbol: "ABC",
                    name: "Holding",
                    type: "share",
                    currency: "AUD",
                    units: 1,
                    current_price: 1,
                    price_date: date,
                },
            ],
            super_account: [
                {
                    id: testId(4),
                    name: "Fund",
                    currency: "AUD",
                    balance: 100,
                    balance_date: date,
                },
            ],
            budget: [
                {
                    id: testId(5),
                    name: "Internet",
                    direction: "expense",
                    amount: 10,
                    currency: "AUD",
                    frequency: "month",
                    next_due: date,
                },
            ],
            wealth_goal: [
                {
                    id: testId(6),
                    name: "Savings",
                    currency: "AUD",
                    target_amount: 100,
                    saved_amount: 0,
                    target_date: null,
                },
            ],
            trade: [
                {
                    id: testId(7),
                    holding_id: testId(3),
                    side: "buy",
                    units: 1,
                    price: 1,
                    fees: 0,
                    date,
                },
            ],
            dividend: [
                {
                    id: testId(8),
                    holding_id: testId(3),
                    amount: 1,
                    franking: 0,
                    withheld: 0,
                    date,
                },
            ],
            super_contribution: [
                {
                    id: testId(9),
                    account_id: testId(4),
                    type: "employer",
                    amount: 1,
                    tax: 0,
                    date,
                },
            ],
            liability_payment: [
                {
                    id: testId(10),
                    liability_id: testId(2),
                    principal: 1,
                    interest: 0,
                    fees: 0,
                    date,
                },
            ],
            asset_valuation: [
                {
                    id: testId(11),
                    asset_id: testId(1),
                    kind: "other",
                    value: 100,
                    date,
                },
            ],
        });
        const state = wealthStateSchema.parse(await readWealth("owner"));
        expect(state.budgets[0].href).toBe(`/budget/budget_${testId(5)}`);
        expect(state.goals[0].href).toBe(`/goals/goal_${testId(6)}`);
        expect(state.trades[0].links).toEqual({
            holding: recordLink("holding", testId(3)),
        });
        expect(state.dividends[0].links).toEqual({
            holding: recordLink("holding", testId(3)),
        });
        expect(state.superContributions[0].links).toEqual({
            super: recordLink("super", testId(4)),
        });
        expect(state.liabilityPayments[0].links).toEqual({
            liability: recordLink("liability", testId(2)),
        });
        expect(state.valuations[0].links).toEqual({
            asset: recordLink("asset", testId(1)),
        });
        expect(owners.length).toBeGreaterThan(10);
        expect(owners.every(([, user]) => user === "owner")).toBe(true);
    });
});
