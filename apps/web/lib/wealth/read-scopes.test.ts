import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { wealthStateSchema } from "@repo/shared/wealth/schemas";
import { DEFAULT_PLANNING_SETTINGS } from "@repo/shared/wealth/types";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@repo/database/server", () => ({
    createDatabaseClient: mocks.client,
}));
const { readWealth } = await import("@repo/database/wealth/read");
const STORED_VEHICLE_IMAGE = `data:image/png;base64,${"AAAA".repeat(4_096)}`;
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

async function fixture(failedTable?: string) {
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
                image: STORED_VEHICLE_IMAGE,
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
                additional_dates: [],
                excluded_dates: [],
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
                currency: "AUD",
                annual_income: 80000,
                annual_expenses: 40000,
                retirement_age: 65,
                current_age: 40,
                expected_return: 6,
                inflation: 2,
                withdrawal_rate: 3,
                include_super: true,
            },
            {
                currency: "NZD",
                annual_income: 95000,
                annual_expenses: 50000,
                retirement_age: 65,
                current_age: 40,
                expected_return: 6,
                inflation: 2,
                withdrawal_rate: 3,
                include_super: false,
            },
        ],
    };
    const { db, calls } = await nativeTableFixture(
        Object.fromEntries(
            Object.entries(tables).map(([table, rows]) => [
                table,
                rows.map((row) => ({
                    user: "owner",
                    deleted_at: null,
                    ...row,
                })),
            ]),
        ),
        failedTable,
    );
    mocks.client.mockResolvedValue(db);

    return calls;
}

describe("wealth read scopes", () => {
    it("paginates snapshots by observation date when historical records are imported later", async () => {
        const { db } = await nativeTableFixture({
            wealth_snapshot: [
                { id: id(1), user: "owner", date: "2026-11-05" },
                { id: id(2), user: "owner", date: "2023-05-14" },
                { id: id(3), user: "owner", date: "2026-03-13" },
                { id: id(4), user: "other", date: "2026-11-06" },
            ].map((row) => ({
                ...row,
                currency: "AUD",
                assets: 100,
                liabilities: 20,
                super: 50,
                capture_kind: "manual",
                created_at: "2026-11-05T00:00:00Z",
                details: null,
                excluded_currencies: [],
                incomplete: false,
            })),
        });
        mocks.client.mockResolvedValue(db);

        // A late import must not displace the newest observation from page one.
        const first = await readWealth("owner", 1, 2, "overview");
        const second = await readWealth("owner", 2, 2, "history");

        expect(first.snapshots.map((row) => row.date)).toEqual([
            "2026-11-05",
            "2026-03-13",
        ]);
        expect(first.pagination.snapshots).toMatchObject({
            total: 3,
            hasMore: true,
        });
        expect(second.snapshots.map((row) => row.date)).toEqual(["2023-05-14"]);
        expect(second.pagination.snapshots.hasMore).toBe(false);
    });

    it("keeps the complete default response and bounded currency plus source reads", async () => {
        const calls = await fixture();
        const state = wealthStateSchema.parse(await readWealth("owner"));
        expect(calls.map((call) => call.table).sort()).toEqual(
            ["instance_config", ...portfolioTables, ...additionalTables].sort(),
        );
        expect(calls.every((call) => !/[a-z]\.\*/.test(call.sql))).toBe(true);
        expect(state.assets[0].vehicle?.image).toBe(STORED_VEHICLE_IMAGE);
        expect(state.budgets).toHaveLength(1);
        expect(state.goals).toHaveLength(1);
        expect(state.trades[0].holdingName).toBe("Holding 1");
        expect(state.dividends).toHaveLength(1);
        expect(state.superContributions[0].accountName).toBe("Super");
        expect(state.snapshots).toHaveLength(1);
        expect(state.planning.annualIncome).toBe(80000);
        await fixture();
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
            await fixture();
            const all = await readWealth("owner", 1, 1);
            const calls = await fixture();
            const scoped = wealthStateSchema.parse(
                await readWealth("owner", 1, 1, scope),
            );
            expect(calls.map((call) => call.table).sort()).toEqual(
                ["instance_config", ...portfolioTables, ...included].sort(),
            );
            expect(Object.keys(scoped).sort()).toEqual(
                [...Object.keys(all), "scope"].sort(),
            );
            expect(scoped.scope).toBe(scope);
            expect(scoped.summary).toEqual(all.summary);
            expect(scoped.summary.netWorth).toBe(130);
            expect(scoped.assets[0].vehicle?.image).toBe(
                scope === "vehicles" ? STORED_VEHICLE_IMAGE : null,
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
                if (call.table === "instance_config") {
                    expect(call.sql).toMatch(
                        /select currency .*where singleton/,
                    );
                    continue;
                }
                expect(call.params).toContain("owner");
                if (call.table === "redbark_account") {
                    expect(
                        call.params.filter((value) => value === "owner"),
                    ).toHaveLength(2);
                    expect(call.sql).toMatch(/"?deleted_at"? is null/);
                }
                if (call.table === "vehicle") {
                    expect(call.sql.includes('"image"')).toBe(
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
        const calls = await fixture();
        const state = await readWealth("owner", 2, 1, "goals");
        expect(state.goals).toEqual([]);
        expect(state.pagination.goals).toEqual({
            page: 2,
            limit: 1,
            total: 1,
            hasMore: false,
        });
        const goalCall = calls.find((call) => call.table === "wealth_goal");
        expect(goalCall).toBeDefined();
        if (!goalCall) throw new Error("Expected goal query");
        expect(goalCall.params).toEqual(expect.arrayContaining(["owner", 1]));
        expect(goalCall.sql).toContain('"deleted_at" is null');
        expect(goalCall.sql).toContain("count(*)");
        expect(state.summary.netWorth).toBe(130);
    });

    it("ignores failures in excluded sources but still fails required reads", async () => {
        await fixture("budget");
        await expect(
            readWealth("owner", 1, 100, "portfolio"),
        ).resolves.toMatchObject({ budgets: [] });
        await fixture("wealth_snapshot");
        await expect(readWealth("owner", 1, 100, "overview")).rejects.toThrow(
            "database_XX000",
        );
        await fixture("holding");
        await expect(readWealth("owner", 1, 100, "portfolio")).rejects.toThrow(
            "database_XX000",
        );
    });
});

afterEach(closeNativeFixtures);
