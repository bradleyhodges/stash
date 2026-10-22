import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    queryRows: vi.fn(),
    queryOne: vi.fn(),
    assignments: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryRows: mocks.queryRows,
    queryOne: mocks.queryOne,
}));
vi.mock("@repo/database/income/receipts", () => ({
    assignmentsByIds: mocks.assignments,
}));

import { PgDialect } from "@repo/database/drizzle/query";
import {
    accountCount,
    spending,
} from "@repo/notifications/repository/spending";

beforeEach(() => {
    vi.resetAllMocks();
    mocks.assignments.mockResolvedValue([]);
});
describe("notification spending database boundary", () => {
    it("preserves minor-unit decimals and scopes both account and connection ownership", async () => {
        mocks.queryRows
            .mockResolvedValueOnce([
                {
                    id: "transaction",
                    user_redbark_id: "connection",
                    account_id: "account",
                    date: "2026-09-15",
                    description: "Groceries",
                    merchant_name: null,
                    amount: "-12345",
                    currency: "AUD",
                    observed_at: "2026-09-16",
                    redbark_category: { name: "Food", deleted_at: null },
                    merchant: null,
                },
            ])
            .mockResolvedValueOnce([]);
        const rows = await spending("owner", "2026-09-01", "2026-09-30");
        expect(rows[0]).toMatchObject({
            amount: 123.45,
            category: "Food",
            merchant: "Groceries",
        });
        const queries = mocks.queryRows.mock.calls.map(([, statement]) =>
            new PgDialect().sqlToQuery(statement),
        );
        expect(queries[0].sql).toContain('a."user"=$1 and u."user"=$2');
        expect(queries[0].params.slice(0, 2)).toEqual(["owner", "owner"]);
        expect(queries[0].sql).toContain(
            "a.deleted_at is null and t.deleted_at is null",
        );
        expect(queries[0].sql).toContain(
            "c.user_redbark_id=t.user_redbark_id and c.id=t.category_id",
        );
        expect(queries[1].params).toEqual(["owner"]);
        expect(mocks.assignments).toHaveBeenCalledWith(
            expect.anything(),
            "owner",
            "transaction_annotation",
            ["transaction"],
            undefined,
        );
    });
    it("rejects a truncated rule set before classifying transactions", async () => {
        mocks.queryRows
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce(Array.from({ length: 201 }, () => ({})));
        await expect(
            spending("owner", "2026-09-01", "2026-09-30"),
        ).rejects.toThrow("Too many records");
        expect(mocks.assignments).not.toHaveBeenCalled();
    });
    it("converts PostgreSQL count strings and retains both ownership predicates", async () => {
        mocks.queryOne.mockResolvedValue({ count: "12" });
        expect(await accountCount("owner")).toBe(12);
        const query = new PgDialect().sqlToQuery(
            mocks.queryOne.mock.calls[0][1],
        );
        expect(query.params).toEqual(["owner", "owner"]);
        expect(query.sql).toContain('a."user"=$1 and u."user"=$2');
    });
});
