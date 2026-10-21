import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: mocks.client,
}));
vi.mock("@repo/database/income/read", () => ({
    incomeContext: async () => ({
        employmentDtos: [],
        rentalDtos: [],
        rules: [],
    }),
    ruleDto: (rule: unknown) => rule,
}));
const { readIncomeReceipts } = await import("@repo/database/income/receipts");
const { spending, largePurchases } = await import(
    "../../../../packages/notifications/repository/spending"
);

type Row = Record<string, unknown>;
function fixture(amount: number, nickname: string | null = null) {
    const rows = [
        "Telco mobile",
        "Telco broadband",
        "Fibre bill",
        "Telco broadband manual",
    ].map((description, index) => ({
        id: String(index),
        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
        date: "2026-10-01",
        description,
        merchant_name: "Telco",
        merchant: null,
        amount,
        currency: "AUD",
        status: "posted",
        deleted_at: null,
        observed_at: "2026-10-01T00:00:00Z",
        redbark_account: {
            is_livemode: true,
            user: "owner",
            name: "Everyday",
            nickname,
            deleted_at: null,
        },
        user_redbark: { user: "owner" },
        redbark_category: { name: "Groceries", deleted_at: null },
    }));
    const tables: Record<string, Row[]> = {
        redbark_transaction: rows,
        transaction_rule: [
            {
                id: "rule",
                user: "owner",
                pattern: "Telco",
                conditions: [["Telco", "broadband"], ["Fibre"]],
                category: "Transfers",
                direction: "any",
                enabled: true,
                is_transfer: true,
            },
        ],
        transaction_annotation: [
            {
                user: "owner",
                user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                transaction_id: "3",
                category: "Utilities",
                note: "",
                is_transfer: false,
            },
        ],
        income_assignment: [],
    };
    const selections: { table: string; columns: string }[] = [];
    mocks.client.mockResolvedValue({
        from(table: string) {
            const filters: ((row: Row) => boolean)[] = [];
            let first = 0,
                last = 499;
            const value = (row: Row, column: string) =>
                column
                    .split(".")
                    .reduce<unknown>(
                        (current, key) => (current as Row)?.[key],
                        row,
                    );
            const query = {
                select: (columns: string) => {
                    selections.push({ table, columns });
                    return query;
                },
                eq: (column: string, expected: unknown) => {
                    filters.push((row) => value(row, column) === expected);
                    return query;
                },
                is: (column: string, expected: unknown) =>
                    query.eq(column, expected),
                in: (column: string, expected: unknown[]) => {
                    filters.push((row) =>
                        expected.includes(value(row, column)),
                    );
                    return query;
                },
                gt: (column: string, expected: number) => {
                    filters.push(
                        (row) => Number(value(row, column)) > expected,
                    );
                    return query;
                },
                or: (expression: string) => {
                    if (expression !== "amount.neq.0,amount.is.null")
                        throw new Error("Unexpected OR filter");
                    filters.push(
                        (row) =>
                            row.amount === null || Number(row.amount) !== 0,
                    );
                    return query;
                },
                lt: (column: string, expected: string | number) => {
                    filters.push((row) =>
                        typeof expected === "number"
                            ? Number(value(row, column)) < expected
                            : String(value(row, column)) < expected,
                    );
                    return query;
                },
                gte: (column: string, expected: string) => {
                    filters.push(
                        (row) => String(value(row, column)) >= expected,
                    );
                    return query;
                },
                order: () => query,
                range: (from: number, to: number) => {
                    first = from;
                    last = to;
                    return query;
                },
                abortSignal: async () => ({
                    data: (tables[table] ?? [])
                        .filter((row) => filters.every((filter) => filter(row)))
                        .slice(first, last + 1),
                    error: null,
                }),
            };
            return query;
        },
    });
    return selections;
}

describe("transaction rule consumers", () => {
    beforeEach(() => vi.clearAllMocks());
    it.each([null, "Credit Card"])(
        "uses the account nickname %s in classified income receipts",
        async (nickname) => {
            const calls = fixture(1000, nickname);
            const result = await readIncomeReceipts("owner", {
                from: "2026-10-01",
                to: "2026-10-01",
                provider: "bank",
                mode: "live",
                page: 1,
                limit: 100,
            });
            expect(
                result.receipts.map((row) => row.source.transactionId).sort(),
            ).toEqual(["0", "3"]);
            expect(result.receipts.map((row) => row.accountName)).toEqual([
                nickname ?? "Everyday",
                nickname ?? "Everyday",
            ]);
            expect(
                calls.find((call) => call.table === "redbark_transaction")
                    ?.columns,
            ).toContain("nickname");
            expect(
                calls.find((call) => call.table === "transaction_rule")
                    ?.columns,
            ).toContain("conditions");
        },
    );
    it("uses AND/OR groups in notification spending and large-purchase totals", async () => {
        const calls = fixture(-1000);
        expect(
            (await spending("owner", "2026-10-01", "2026-10-01")).map(
                (row) => row.category,
            ),
        ).toEqual(["Groceries", "Utilities"]);
        expect(await largePurchases("owner", "2026-10-01", 5)).toEqual({
            count: 2,
            amount: 20,
        });
        expect(
            calls.find((call) => call.table === "transaction_rule")?.columns,
        ).toContain("conditions");
    });
});
