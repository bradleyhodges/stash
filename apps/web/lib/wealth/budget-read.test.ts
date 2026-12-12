import { createHash } from "node:crypto";

import { planOccurrences } from "@repo/database/budget/schedule";
import {
    closeNativeFixtures,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createDatabaseClient: vi.fn(),
}));
const testId = (seed: string) =>
    `0${createHash("sha256").update(seed).digest("hex").slice(0, 25).toUpperCase()}`;

const bank = vi.hoisted(() =>
    vi.fn().mockResolvedValue({ accounts: [], detailsByAccount: new Map() }),
);
vi.mock("@repo/database/wealth/accounts", () => ({
    readBankAccountContext: bank,
}));
const matching = vi.hoisted(() =>
    vi.fn().mockResolvedValue({
        links: new Map(),
        statuses: new Map(),
        sources: [],
        automaticPaymentDates: new Map(),
    }),
);
vi.mock("@repo/database/budget-matching/read", () => ({
    readBillMatchingProjection: matching,
}));
const { readBudgetPlan } = await import("@repo/database/budget/read");

const budgetId = testId("bill-with-next-due");
const recurringBill = {
    id: budgetId,
    user: "owner",
    name: "Internet",
    direction: "expense",
    amount: 100,
    currency: "AUD",
    frequency: "month",
    next_due: "2026-12-08",
};

type Row = Record<string, unknown>;
async function client(tables: Record<string, Row[]>, fail?: string) {
    const fixture = await nativeTableFixture(tables, fail);

    return fixture;
}

describe("connected plan service queries", () => {
    beforeEach(() => {
        bank.mockClear();
        matching.mockClear();
    });
    it.each([
        ["week", "2026-11-04", "2026-12-09"],
        ["fortnight", "2026-11-01", "2026-12-13"],
        ["month", "2026-08-31", "2026-12-31"],
        ["two-months", "2026-08-31", "2026-12-31"],
        ["quarter", "2026-07-31", "2027-01-31"],
        ["year", "2020-02-29", "2027-02-28"],
    ])(
        "rolls an expired %s date forward from its original cadence",
        async (frequency, nextDue, expected) => {
            const { db } = await client({
                budget: [{ ...recurringBill, frequency, next_due: nextDue }],
            });

            const plan = await readBudgetPlan("owner", "2026-12-09", db);

            expect(plan.entries[0].budget?.nextDue).toBe(expected);
        },
    );

    it("moves a matched bill to the next payment date, including across a month boundary", async () => {
        const { db } = await client({ budget: [recurringBill] });
        const projection = {
            links: new Map(),
            statuses: new Map(),
            sources: [],
            automaticPaymentDates: new Map([
                [`budget:${budgetId}`, "2026-12-09"],
            ]),
        };
        matching
            .mockResolvedValueOnce(projection)
            .mockResolvedValueOnce(projection);

        const december = await readBudgetPlan("owner", "2026-12-09", db);
        const january = await readBudgetPlan("owner", "2027-01-01", db);

        expect(december.entries[0].budget?.nextDue).toBe("2027-01-09");
        expect(january.entries[0].budget?.nextDue).toBe("2027-01-09");
        expect(
            planOccurrences(december.entries, "2026-12-01", "2027-01-31").map(
                ({ date }) => date,
            ),
        ).toEqual(["2026-12-08", "2027-01-09"]);
    });

    it("keeps a due date actionable today when matching has not found a payment", async () => {
        const { db } = await client({ budget: [recurringBill] });
        const projection = {
            links: new Map(),
            statuses: new Map([[`budget:${budgetId}`, { status: "not_paid" }]]),
            sources: [],
            automaticPaymentDates: new Map(),
        };
        matching
            .mockResolvedValueOnce(projection)
            .mockResolvedValueOnce(projection);

        const today = await readBudgetPlan("owner", "2026-12-08", db);
        const tomorrow = await readBudgetPlan("owner", "2026-12-09", db);

        expect(today.entries[0].budget?.nextDue).toBe("2026-12-08");
        expect(tomorrow.entries[0].budget?.nextDue).toBe("2027-01-08");
    });

    it("skips excluded yearly dates across more than one calendar year", async () => {
        const { db } = await client({
            budget: [
                {
                    ...recurringBill,
                    frequency: "year",
                    excluded_dates: ["2027-12-08", "2028-12-08"],
                },
            ],
        });

        const plan = await readBudgetPlan("owner", "2026-12-09", db);

        expect(plan.entries[0].budget?.nextDue).toBe("2029-12-08");
    });

    it("defaults budget display preferences for users without saved editor state", async () => {
        const { db } = await client({});
        const plan = await readBudgetPlan("owner", "2026-10-09", db);
        expect(plan.editor).toMatchObject({
            showCategoryTotals: false,
            showCents: true,
        });
    });
    it("includes live owner-scoped categories even when the budget has no items", async () => {
        const row = {
            user_redbark_id: testId("connection"),
            user_redbark: { user: "owner" },
            deleted_at: null,
            archived: false,
            parent_id: null,
            source_parent_id: null,
            position: 0,
            color: null,
            icon: null,
            changed_at: "2026-10-12",
        };
        const { db } = await client({
            redbark_category: [
                {
                    ...row,
                    id: testId("car"),
                    name: "Car",
                    tabler_icon: "IconCar",
                },
                {
                    ...row,
                    id: testId("other"),
                    name: "Private",
                    user_redbark: { user: "other" },
                },
                { ...row, id: testId("old"), name: "Archived", archived: true },
            ],
        });
        const plan = await readBudgetPlan("owner", "2026-10-12", db);
        expect(plan.entries).toEqual([]);
        expect(plan.categories).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ name: "Car", tablerIcon: "IconCar" }),
                expect.objectContaining({ name: "Subscriptions" }),
                expect.objectContaining({ name: "Treats and wants" }),
                expect.objectContaining({ name: "Hobbies" }),
                expect.objectContaining({ name: "Business" }),
            ]),
        );
    });
    it("preserves the account name while omitting sensitive account details", async () => {
        bank.mockResolvedValueOnce({
            accounts: [
                {
                    id: testId("account"),
                    name: "Savings",
                    currency: "AUD",
                    type: "SAVINGS",
                    institution: "Bank",
                    number: "123456789",
                    balance: 123456,
                },
            ],
            detailsByAccount: new Map(),
        });
        const plan = await readBudgetPlan(
            "owner",
            "2026-10-09",
            (await client({})).db,
        );
        expect(plan.accounts[0].name).toBe("Savings");
        expect(plan.accounts[0]).not.toHaveProperty("number");
        expect(plan.accounts[0]).not.toHaveProperty("balance");
    });
    it("reads every page, scopes ownership, excludes archived sources and requires owned rental properties", async () => {
        const manual = {
            user: "owner",
            deleted_at: null,
            name: "Fixture",
            direction: "expense",
            amount: 1,
            currency: "AUD",
            frequency: "month",
            next_due: "2026-10-01",
        };
        const rental = {
            user: "owner",
            deleted_at: null,
            name: "Rent",
            amount: 500,
            currency: "AUD",
            frequency: "week",
            start_date: "2026-01-01",
            end_date: null,
            next_due: "2026-10-01",
            linked_account: null,
        };
        const { db, calls } = await client({
            budget: [
                ...Array.from({ length: 1201 }, (_, i) => ({
                    ...manual,
                    id: testId(String(i)),
                })),
                {
                    ...manual,
                    id: testId("foreign"),
                    user: "other",
                    amount: 9999,
                },
                { ...manual, id: testId("archived"), deleted_at: "2026-10-01" },
            ],
            property: [
                {
                    id: testId("owned"),
                    user: "owner",
                    deleted_at: null,
                    name: "Home",
                },
                {
                    id: testId("foreign"),
                    user: "other",
                    deleted_at: null,
                    name: "Private",
                },
                {
                    id: testId("archived"),
                    user: "owner",
                    deleted_at: "2026-10-01",
                    name: "Old",
                },
            ],
            rental_income: [
                {
                    ...rental,
                    id: testId("valid"),
                    property_id: testId("owned"),
                },
                {
                    ...rental,
                    id: testId("invalid"),
                    property_id: testId("foreign"),
                },
                {
                    ...rental,
                    id: testId("old"),
                    property_id: testId("archived"),
                },
                {
                    ...rental,
                    id: testId("other"),
                    user: "other",
                    property_id: testId("owned"),
                },
            ],
        });
        const plan = await readBudgetPlan("owner", "2026-10-09", db);
        expect(plan.entries.filter((e) => e.source === "budget")).toHaveLength(
            1201,
        );
        expect(
            plan.entries
                .filter((e) => e.source === "rental")
                .map((e) => e.sourceId),
        ).toEqual([testId("valid")]);
        expect(plan.monthlyExpenses).toBe(1201);
        expect(
            calls
                .filter((call) => call.table === "budget")
                .map((call) => call.params.at(-1)),
        ).toEqual([0, 500, 1000]);
        expect(bank).toHaveBeenCalledWith(
            "owner",
            { $client: db.$client },
            undefined,
            undefined,
        );
    });
    it("fails visibly rather than returning partial totals if a source query fails", async () => {
        const { db } = await client({}, "liability");
        await expect(readBudgetPlan("owner", "2026-10-09", db)).rejects.toThrow(
            "database_XX000",
        );
    });
    it("scopes saved account assignments, allocations and goals to the owner", async () => {
        const saving = {
            id: testId("saving"),
            user: "owner",
            deleted_at: null,
            name: "My savings",
            preset: "custom",
            mode: "fixed",
            amount: 20,
            account_id: null,
            goal_id: testId("goal"),
            enabled: true,
        };
        const goal = {
            id: testId("goal"),
            user: "owner",
            deleted_at: null,
            name: "My goal",
            currency: "AUD",
            target_amount: 100,
            saved_amount: 0,
            target_date: null,
        };
        const { db } = await client({
            budget: [
                {
                    id: testId("bill"),
                    user: "owner",
                    deleted_at: null,
                    name: "Bill",
                    direction: "expense",
                    amount: 10,
                    currency: "AUD",
                    frequency: "month",
                    next_due: "2026-10-01",
                },
            ],
            budget_assignment: [
                {
                    user: "other",
                    source_key: `budget:${testId("bill")}`,
                    category: "Private category",
                    merchant: "Private",
                    account_id: null,
                    funding_source_key: null,
                },
            ],
            budget_editor_state: [
                {
                    user: "other",
                    revision: "private",
                    show_category_totals: false,
                    show_cents: true,
                    category_order: ["Private"],
                    item_order: [`budget:${testId("private")}`],
                    visible_columns: ["yearly"],
                },
                {
                    user: "owner",
                    revision: "owned",
                    payday_source: "all:month",
                    show_category_totals: true,
                    show_cents: false,
                    category_order: ["Bills"],
                    item_order: [`budget:${testId("bill")}`],
                    visible_columns: ["monthly", "status"],
                },
            ],
            budget_allocation: [
                saving,
                { ...saving, id: testId("foreign"), user: "other" },
                { ...saving, id: testId("archived"), deleted_at: "2026-10-01" },
            ],
            wealth_goal: [
                goal,
                { ...goal, id: testId("foreign"), user: "other" },
                { ...goal, id: testId("archived"), deleted_at: "2026-10-01" },
            ],
        });
        const plan = await readBudgetPlan("owner", "2026-10-09", db);
        expect(plan.allocations.map((a) => a.id)).toEqual([testId("saving")]);
        expect(plan.goals.map((g) => g.id)).toEqual([testId("goal")]);
        expect(plan.entries[0].category).toBe("Uncategorised");
        expect(plan.entries[0].merchant).toBe("");
        expect(plan.editor).toEqual({
            revision: "owned",
            paydaySource: "all:month",
            showCategoryTotals: true,
            showCents: false,
            categoryOrder: ["Bills"],
            itemOrder: [`budget:${testId("bill")}`],
            visibleColumns: ["monthly", "status"],
        });
        expect(matching).toHaveBeenCalledWith(
            "owner",
            "2026-10-01",
            "2026-11-01",
            db.$client,
            {
                through: "2026-10-09",
                fromBySource: new Map([
                    [`budget:${testId("bill")}`, "2026-10-01"],
                ]),
            },
        );
    });
});

afterEach(closeNativeFixtures);
