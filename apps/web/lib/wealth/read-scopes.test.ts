import type { SupabaseClient } from "@repo/database/server";
import { wealthStateSchema } from "@repo/database/wealth/schemas";
import { DEFAULT_PLANNING_SETTINGS } from "@repo/database/wealth/types";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: mocks.client,
}));
const { readWealth } = await import("@repo/database/wealth/read");
const id = (value: number) => value.toString().padStart(26, "0");
const date = "2026-10-18";
const portfolioTables = [
    "property",
    "vehicle",
    "other_asset",
    "liability",
    "redbark_account",
    "holding",
    "super_account",
];
const additionalTables = [
    "budget",
    "wealth_goal",
    "trade",
    "dividend",
    "super_contribution",
    "liability_payment",
    "asset_valuation",
    "wealth_snapshot",
    "wealth_planning",
];

function fixture(failedTable?: string) {
    const tables: Record<string, object[]> = {
        vehicle: [
            {
                id: id(10),
                deleted_at: null,
                name: "Vehicle",
                currency: "AUD",
                loan_linked_liability: null,
                registration_linked_budget: null,
                insurance_linked_budget: null,
                servicing_linked_budget: null,
                wealth_purchase_value: null,
                purchase_value: 0,
                wealth_current_value: null,
                current_value: 0,
                valuation_date: date,
                make: null,
                model: null,
                model_year: null,
                build_year: null,
                colour: null,
                vin: null,
                registration_number: null,
                registration_state: null,
                garaging_state: null,
                average_annual_kms: null,
                added_value_accessories: null,
                condition: null,
                image: "data:image/png;base64,c2FtcGxl",
            },
        ],
        holding: [1, 2].map((value) => ({
            id: id(value),
            name: `Holding ${value}`,
            symbol: `H${value}`,
            type: "share",
            currency: "AUD",
            units: value,
            current_price: 10,
            price_date: date,
        })),
        super_account: [
            {
                id: id(3),
                name: "Super",
                currency: "AUD",
                balance: 100,
                balance_date: date,
            },
        ],
        budget: [
            {
                id: id(4),
                name: "Internet",
                direction: "expense",
                amount: 20,
                currency: "AUD",
                frequency: "month",
                next_due: date,
            },
        ],
        wealth_goal: [
            {
                id: id(5),
                name: "Holiday",
                currency: "AUD",
                target_amount: 1000,
                saved_amount: 10,
                target_date: null,
            },
        ],
        trade: [
            {
                id: id(6),
                holding_id: id(1),
                side: "buy",
                units: 1,
                price: 10,
                fees: 0,
                date,
            },
        ],
        dividend: [
            {
                id: id(7),
                holding_id: id(1),
                amount: 1,
                franking: 0,
                withheld: 0,
                date,
            },
        ],
        super_contribution: [
            {
                id: id(8),
                account_id: id(3),
                type: "employer",
                amount: 10,
                tax: 1,
                date,
            },
        ],
        wealth_snapshot: [
            {
                id: id(9),
                capture_kind: "daily",
                created_at: `${date}T00:00:00Z`,
                details: null,
                date,
                currency: "AUD",
                assets: 30,
                liabilities: 0,
                super: 100,
                excluded_currencies: [],
                incomplete: false,
            },
        ],
        wealth_planning: [
            {
                annual_income: 80000,
                annual_expenses: 40000,
                retirement_age: 65,
                current_age: 40,
                expected_return: 6,
                inflation: 2,
                withdrawal_rate: 3,
                include_super: true,
            },
        ],
    };
    const calls: Array<{
        table: string;
        filters: Array<[string, string, unknown]>;
        range?: [number, number];
        counted: boolean;
        columns: string;
    }> = [];
    const db = {
        from(table: string) {
            const call: (typeof calls)[number] = {
                table,
                filters: [],
                counted: false,
                columns: "*",
            };
            calls.push(call);
            const result = () => ({
                data: (tables[table] ?? [])
                    .slice(
                        call.range?.[0] ?? 0,
                        call.range ? call.range[1] + 1 : undefined,
                    )
                    .map((row) =>
                        Object.fromEntries(
                            Object.entries(row).filter(([key]) =>
                                call.columns.split(",").includes(key),
                            ),
                        ),
                    ),
                count: tables[table]?.length ?? 0,
                error: failedTable === table ? { code: "XX000" } : null,
            });
            const query = {
                select: (columns: string, options?: { count: string }) => {
                    call.columns = columns;
                    call.counted = options?.count === "exact";
                    return query;
                },
                eq: (field: string, value: unknown) => {
                    call.filters.push(["eq", field, value]);
                    return query;
                },
                is: (field: string, value: unknown) => {
                    call.filters.push(["is", field, value]);
                    return query;
                },
                order: () => query,
                range: (from: number, to: number) => {
                    call.range = [from, to];
                    return query;
                },
                abortSignal: (signal: AbortSignal) => {
                    expect(signal).toBeInstanceOf(AbortSignal);
                    return query;
                },
                maybeSingle: () =>
                    Promise.resolve({
                        ...result(),
                        data: tables[table]?.[0] ?? null,
                    }),
                // biome-ignore lint/suspicious/noThenProperty: Match the database client's query contract.
                then: (
                    resolve: (value: ReturnType<typeof result>) => unknown,
                ) => Promise.resolve(result()).then(resolve),
            };
            return query;
        },
    } as unknown as SupabaseClient;
    mocks.client.mockResolvedValue(db);
    return calls;
}

describe("wealth read scopes", () => {
    it("keeps the complete default response and all sixteen source reads", async () => {
        const calls = fixture();
        const state = wealthStateSchema.parse(await readWealth("owner"));
        expect(calls.map((call) => call.table).sort()).toEqual(
            [...portfolioTables, ...additionalTables].sort(),
        );
        expect(calls.every((call) => !call.columns.includes("*"))).toBe(true);
        expect(state.budgets).toHaveLength(1);
        expect(state.goals).toHaveLength(1);
        expect(state.trades[0].holdingName).toBe("Holding 1");
        expect(state.dividends).toHaveLength(1);
        expect(state.superContributions[0].accountName).toBe("Super");
        expect(state.snapshots).toHaveLength(1);
        expect(state.planning.annualIncome).toBe(80000);
        fixture();
        expect(await readWealth("owner", 1, 100, "all")).toEqual(state);
    });

    it.each([
        ["portfolio", []],
        ["vehicles", []],
        ["overview", ["wealth_snapshot"]],
        ["investments", ["trade", "dividend"]],
        ["super", ["super_contribution"]],
        ["goals", ["wealth_goal"]],
        [
            "history",
            ["liability_payment", "asset_valuation", "wealth_snapshot"],
        ],
        ["planning", ["wealth_planning"]],
    ] as const)(
        "reads only %s inputs without changing portfolio totals or response shape",
        async (scope, included) => {
            fixture();
            const all = await readWealth("owner", 1, 1);
            const calls = fixture();
            const scoped = wealthStateSchema.parse(
                await readWealth("owner", 1, 1, scope),
            );
            expect(calls.map((call) => call.table).sort()).toEqual(
                [...portfolioTables, ...included].sort(),
            );
            expect(Object.keys(scoped).sort()).toEqual(
                [...Object.keys(all), "scope"].sort(),
            );
            expect(scoped.scope).toBe(scope);
            expect(scoped.summary).toEqual(all.summary);
            expect(scoped.summary.netWorth).toBe(130);
            expect(scoped.assets[0].vehicle?.image).toBe(
                scope === "vehicles" ? all.assets[0].vehicle?.image : null,
            );
            expect(scoped.holdings).toHaveLength(1);
            expect(scoped.pagination.holdings).toEqual({
                page: 1,
                limit: 1,
                total: 2,
                hasMore: true,
            });
            expect(scoped.planning).toEqual(
                scope === "planning" ? all.planning : DEFAULT_PLANNING_SETTINGS,
            );
            for (const call of calls) {
                expect(call.filters).toContainEqual(["eq", "user", "owner"]);
                if (call.table === "redbark_account") {
                    expect(call.filters).toContainEqual([
                        "eq",
                        "user_redbark.user",
                        "owner",
                    ]);
                    expect(call.filters).toContainEqual([
                        "is",
                        "deleted_at",
                        null,
                    ]);
                }
                if (call.table === "vehicle") {
                    expect(call.columns.split(",").includes("image")).toBe(
                        scope === "vehicles",
                    );
                }
            }
            const optionalCollections = {
                budget: "budgets",
                wealth_goal: "goals",
                trade: "trades",
                dividend: "dividends",
                super_contribution: "superContributions",
                liability_payment: "liabilityPayments",
                asset_valuation: "valuations",
                wealth_snapshot: "snapshots",
            } as const;
            for (const [table, collection] of Object.entries(
                optionalCollections,
            )) {
                if (included.some((name) => name === table)) {
                    expect(scoped[collection]).toEqual(all[collection]);
                    expect(scoped.pagination[collection]).toEqual(
                        all.pagination[collection],
                    );
                } else {
                    expect(scoped[collection]).toEqual([]);
                    expect(scoped.pagination[collection]).toEqual({
                        page: 1,
                        limit: 1,
                        total: 0,
                        hasMore: false,
                    });
                }
            }
        },
    );

    it("preserves independent activity pagination and active goal ownership filters", async () => {
        const calls = fixture();
        const state = await readWealth("owner", 2, 1, "goals");
        expect(state.goals).toEqual([]);
        expect(state.pagination.goals).toEqual({
            page: 2,
            limit: 1,
            total: 1,
            hasMore: false,
        });
        expect(
            calls.find((call) => call.table === "wealth_goal"),
        ).toMatchObject({
            counted: true,
            range: [1, 1],
            filters: [
                ["eq", "user", "owner"],
                ["is", "deleted_at", null],
            ],
        });
        expect(state.summary.netWorth).toBe(130);
    });

    it("ignores failures in excluded sources but still fails required reads", async () => {
        fixture("budget");
        await expect(
            readWealth("owner", 1, 100, "portfolio"),
        ).resolves.toMatchObject({ budgets: [] });
        fixture("wealth_snapshot");
        await expect(readWealth("owner", 1, 100, "overview")).rejects.toThrow(
            "database_XX000",
        );
        fixture("holding");
        await expect(readWealth("owner", 1, 100, "portfolio")).rejects.toThrow(
            "database_XX000",
        );
    });
});
