import type { SupabaseClient } from "@repo/database/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: vi.fn(),
}));
const bank = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock("@repo/database/wealth/accounts", () => ({ readBankAccounts: bank }));
const { readBudgetPlan } = await import("@repo/database/budget/read");

type Row = Record<string, unknown>;
/** Test-only PostgREST adapter: filters and pagination are executed against mixed-ownership fixtures. */
function client(tables: Record<string, Row[]>, fail?: string) {
    const ranges: [string, number][] = [];
    const db = {
        from(table: string) {
            let rows = tables[table] ?? [];
            let from = 0,
                to = Number.POSITIVE_INFINITY;
            const query = {
                select() {
                    return query;
                },
                eq(column: string, value: unknown) {
                    rows = rows.filter((r) => r[column] === value);
                    return query;
                },
                is(column: string, value: unknown) {
                    rows = rows.filter((r) => r[column] === value);
                    return query;
                },
                in(column: string, values: unknown[]) {
                    rows = rows.filter((r) => values.includes(r[column]));
                    return query;
                },
                order() {
                    return query;
                },
                range(a: number, b: number) {
                    from = a;
                    to = b;
                    ranges.push([table, from]);
                    return query;
                },
                abortSignal() {
                    return Promise.resolve({
                        data: rows.slice(from, to + 1),
                        error:
                            table === fail ? { code: "fixture_failure" } : null,
                    });
                },
            };
            return query;
        },
    };
    return { db: db as unknown as SupabaseClient, ranges };
}

describe("connected plan service queries", () => {
    beforeEach(() => bank.mockClear());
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
        const { db, ranges } = client({
            budget: [
                ...Array.from({ length: 1201 }, (_, i) => ({
                    ...manual,
                    id: String(i),
                })),
                { ...manual, id: "foreign", user: "other", amount: 9999 },
                { ...manual, id: "archived", deleted_at: "2026-10-01" },
            ],
            property: [
                { id: "owned", user: "owner", deleted_at: null, name: "Home" },
                {
                    id: "foreign",
                    user: "other",
                    deleted_at: null,
                    name: "Private",
                },
                {
                    id: "archived",
                    user: "owner",
                    deleted_at: "2026-10-01",
                    name: "Old",
                },
            ],
            rental_income: [
                { ...rental, id: "valid", property_id: "owned" },
                { ...rental, id: "invalid", property_id: "foreign" },
                { ...rental, id: "old", property_id: "archived" },
                { ...rental, id: "other", user: "other", property_id: "owned" },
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
        ).toEqual(["valid"]);
        expect(plan.monthlyExpenses).toBe(1201);
        expect(
            ranges
                .filter(([table]) => table === "budget")
                .map(([, offset]) => offset),
        ).toEqual([0, 500, 1000]);
        expect(bank).toHaveBeenCalledWith("owner", db);
    });
    it("fails visibly rather than returning partial totals if a source query fails", async () => {
        const { db } = client({}, "liability");
        await expect(readBudgetPlan("owner", "2026-10-09", db)).rejects.toThrow(
            "database_fixture_failure",
        );
    });
});
