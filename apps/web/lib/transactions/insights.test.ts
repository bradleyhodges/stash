import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
    page: vi.fn(),
    classify: vi.fn(),
    currency: vi.fn(),
}));
vi.mock("@repo/database/instance-config/currency", () => ({
    readReportingCurrency: mocks.currency,
}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryDtoPage: mocks.page,
}));

import { PgDialect } from "@repo/database/drizzle/query";

vi.mock("@repo/database/income/receipts", async () => ({
    ...(await vi.importActual<typeof import("@repo/database/income/receipts")>(
        "@repo/database/income/receipts",
    )),
    classifyIncomeCandidates: mocks.classify,
}));
const { readCashFlow } = await import("@repo/database/transactions/insights");
type Row = Record<string, unknown>;
interface Filter {
    column: string;
    op: string;
    value: unknown;
}
function fixture(rows: Row[], annotations: Row[] = [], rules: Row[] = []) {
    const calls: {
        table: string;
        filters: Filter[];
        start: number;
        order: string[];
    }[] = [];
    const tables: Record<string, Row[]> = {
        redbark_transaction: rows,
        transaction_annotation: annotations,
        transaction_rule: rules,
    };
    mocks.page.mockImplementation(async (_db, statement, options) => {
        const compiled = new PgDialect().sqlToQuery(statement);
        const table = compiled.sql.includes("from stash.redbark_transaction")
            ? "redbark_transaction"
            : compiled.sql.includes("from stash.transaction_rule")
              ? "transaction_rule"
              : "transaction_annotation";
        const filters: Filter[] = [];
        const parameter = (pattern: RegExp) => {
            const match = pattern.exec(compiled.sql);

            return match ? compiled.params[Number(match[1]) - 1] : undefined;
        };
        let order: string[];
        if (table === "redbark_transaction") {
            expect(compiled.sql).toContain(
                "a.user_redbark_id=t.user_redbark_id and a.id=t.account_id",
            );
            expect(compiled.sql).toContain(
                "c.user_redbark_id=t.user_redbark_id and c.id=t.category_id",
            );
            expect(compiled.sql).toContain(
                "order by t.date,t.user_redbark_id,t.account_id,t.id",
            );
            filters.push(
                {
                    column: "redbark_account.user",
                    op: "eq",
                    value: parameter(/a\."user"=\$(\d+)/),
                },
                {
                    column: "user_redbark.user",
                    op: "eq",
                    value: parameter(/u\."user"=\$(\d+)/),
                },
            );
            for (const column of ["redbark_account.deleted_at", "deleted_at"])
                filters.push({ column, op: "eq", value: null });
            expect(compiled.sql).toContain(
                "a.deleted_at is null and t.deleted_at is null and t.status='posted'",
            );
            filters.push(
                { column: "status", op: "eq", value: "posted" },
                {
                    column: "date",
                    op: "gte",
                    value: parameter(/t\.date>=\$(\d+)/),
                },
                {
                    column: "date",
                    op: "lt",
                    value: parameter(/t\.date<\$(\d+)/),
                },
            );
            const accountValues = /t\.account_id in \(([^)]+)\)/.exec(
                compiled.sql,
            )?.[1];
            if (accountValues)
                filters.push({
                    column: "account_id",
                    op: "in",
                    value: [...accountValues.matchAll(/\$(\d+)/g)].map(
                        (match) => compiled.params[Number(match[1]) - 1],
                    ),
                });
            const pattern = parameter(/t\.description ilike \$(\d+)/);
            if (pattern)
                filters.push({
                    column: "description",
                    op: "ilike",
                    value: pattern,
                });
            order = ["date", "user_redbark_id", "account_id", "id"];
        } else {
            filters.push({
                column: "user",
                op: "eq",
                value: parameter(/"user"=\$(\d+)/),
            });
            if (table === "transaction_annotation") {
                const ids =
                    /transaction_id in \(([^)]+)\)/.exec(compiled.sql)?.[1] ??
                    "";
                filters.push({
                    column: "transaction_id",
                    op: "in",
                    value: [...ids.matchAll(/\$(\d+)/g)].map(
                        (match) => compiled.params[Number(match[1]) - 1],
                    ),
                });
            }
            order = [];
        }
        calls.push({ table, filters, start: options.offset, order });
        const selected = (tables[table] ?? []).filter((row) =>
            filters.every((f) => {
                const value = f.column
                    .split(".")
                    .reduce<unknown>((r, col) => (r as Row)?.[col], row);
                if (f.op === "in")
                    return (f.value as unknown[]).includes(value);
                if (f.op === "gte") return String(value) >= String(f.value);
                if (f.op === "lt") return String(value) < String(f.value);
                if (f.op === "ilike")
                    return String(value)
                        .toLowerCase()
                        .includes(
                            String(f.value)
                                .slice(1, -1)
                                .replace(/\\([%_\\])/g, "$1")
                                .toLowerCase(),
                        );

                return value === f.value;
            }),
        );

        return {
            data: selected.slice(
                options.offset,
                options.offset + options.limit,
            ),
            error: null,
            count: null,
        };
    });

    return calls;
}
function bank(id: string, amount = -100, extra: Row = {}): Row {
    return {
        id,
        user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
        account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
        date: "2026-10-02",
        description: "Grocer",
        merchant_name: "Grocer",
        merchant_id: null,
        amount,
        currency: "AUD",
        status: "posted",
        observed_at: "2026-10-09T00:00:00Z",
        deleted_at: null,
        redbark_account: { user: "owner", deleted_at: null, name: "Everyday" },
        user_redbark: { user: "owner" },
        redbark_category: { name: "Groceries", deleted_at: null },
        merchant: null,
        ...extra,
    };
}
const filters = {
    from: "2026-10-01",
    to: "2026-10-09",
    account: "",
    search: "",
};
describe("owned cached cash flow", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.currency.mockResolvedValue("AUD");
        mocks.classify.mockImplementation(async (_db, _user, candidates) =>
            candidates.map((c: Row) => ({ ...c, target: null })),
        );
    });
    it.each(["AUD", "NZD", "USD"])(
        "totals only %s while retaining exclusions and receipt currency",
        async (currency) => {
            mocks.currency.mockResolvedValue(currency);
            fixture(
                ["AUD", "NZD", "USD"].flatMap((code) => [
                    bank(`${code}-income`, 12345, {
                        currency: code.toLowerCase(),
                    }),
                    bank(`${code}-expense`, -2345, { currency: code }),
                ]),
            );
            const result = await readCashFlow("owner", filters);
            expect(result).toMatchObject({
                currency,
                inflow: 123.45,
                outflow: 23.45,
                net: 100,
                count: 2,
            });
            expect(result.coverage.excludedCurrencyCount).toBe(4);
            expect(result.coverage.excludedCurrencies.sort()).toEqual(
                ["AUD", "NZD", "USD"]
                    .filter((code) => code !== currency)
                    .sort(),
            );
            expect(mocks.classify.mock.calls[0][2]).toEqual([
                expect.objectContaining({ currency }),
            ]);
        },
    );
    it("requires complete condition groups before excluding transfer payments", async () => {
        fixture(
            [
                bank("partial", -1000, { description: "Telco mobile" }),
                bank("and", -2000, { description: "Telco broadband" }),
                bank("or", -3000, { description: "Fibre bill" }),
            ],
            [],
            [
                {
                    id: "rule",
                    user: "owner",
                    pattern: "Telco",
                    conditions: [["Telco", "broadband"], ["Fibre"]],
                    category: "Transfers",
                    direction: "expense",
                    enabled: true,
                    is_transfer: true,
                },
            ],
        );
        const result = await readCashFlow("owner", filters);
        expect(result).toMatchObject({
            count: 1,
            outflow: 10,
            coverage: { transfers: 2 },
        });
    });
    it("reads every page and enforces both ownership joins, posting status and active rows", async () => {
        const rows = Array.from({ length: 1001 }, (_, i) => bank(String(i)));
        const calls = fixture([
            ...rows,
            bank("foreign-account", -9900, {
                redbark_account: { user: "victim", deleted_at: null },
            }),
            bank("foreign-connection", -9900, {
                user_redbark: { user: "victim" },
            }),
            bank("pending", -9900, { status: "pending" }),
            bank("01ARZ3NDEKTSV4RRFFQ69G5FA8", -9900, {
                deleted_at: "2026-10-02",
            }),
        ]);
        const flow = await readCashFlow("owner", filters);
        expect(flow).toMatchObject({ count: 1001, outflow: 1001, inflow: 0 });
        const reads = calls.filter((c) => c.table === "redbark_transaction");
        expect(reads.map((c) => c.start)).toEqual([0, 500, 1000]);
        expect(reads[0]?.order).toEqual([
            "date",
            "user_redbark_id",
            "account_id",
            "id",
        ]);
        expect(
            calls.every(
                (c) =>
                    c.table === "redbark_transaction" ||
                    c.filters.some(
                        (f) => f.column === "user" && f.value === "owner",
                    ),
            ),
        ).toBe(true);
    });
    it("uses manual annotations ahead of rules and rejects foreign/composite-colliding annotations", async () => {
        const annotation = {
            user: "owner",
            user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
            account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            transaction_id: "reviewed",
            category: "Dining",
            note: "",
            is_transfer: false,
        };
        fixture(
            [
                bank("reviewed"),
                bank("rule-transfer"),
                bank("untouched", -100, {
                    description: "Shop",
                    merchant_name: "Shop",
                }),
            ],
            [
                annotation,
                {
                    ...annotation,
                    user: "victim",
                    transaction_id: "untouched",
                    is_transfer: true,
                },
                {
                    ...annotation,
                    account_id: "different",
                    transaction_id: "untouched",
                    is_transfer: true,
                },
            ],
            [
                {
                    user: "owner",
                    id: "rule",
                    name: "Transfer",
                    pattern: "grocer",
                    direction: "expense",
                    category: "Transfer",
                    is_transfer: true,
                    enabled: true,
                },
            ],
        );
        const flow = await readCashFlow("owner", filters);
        expect(flow.coverage.transfers).toBe(1);
        expect(flow.categories[0].links).toEqual({
            accounts: [
                {
                    type: "account",
                    id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
                    href: "/accounts/account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
                },
            ],
            sources: [],
        });
        expect(flow.categories).toMatchObject([
            { name: "Dining", amount: 1, count: 1 },
            { name: "Groceries", amount: 1, count: 1 },
        ]);
    });
    it("normalises boundary dates and reports currency and missing-amount exclusions", async () => {
        fixture([
            bank("start", -200, { date: "2026-09-30T16:00:00Z" }),
            bank("outside", -300, { date: "2026-10-09T16:00:00Z" }),
            bank("foreign", -100, { currency: "USD" }),
            bank("01ARZ3NDEKTSV4RRFFQ69G5FA9", -100, { amount: null }),
        ]);
        const flow = await readCashFlow("owner", filters);
        expect(flow.outflow).toBe(2);
        expect(flow.coverage).toMatchObject({
            excludedCurrencies: ["USD"],
            excludedCurrencyCount: 1,
            unavailable: 1,
        });
    });
    it("shares income classification and excludes ignored receipts and income transfers", async () => {
        fixture([
            bank("salary", 100000),
            bank("rent", 20000),
            bank("unmatched", 5000),
            bank("transfer", 10000),
            bank("ignored", 10000),
        ]);
        mocks.classify.mockImplementation(async (_db, user, candidates) => {
            expect(user).toBe("owner");

            return candidates.map(
                (c: {
                    source: { transactionId: string; provider: string };
                }) => {
                    expect(c.source.provider).toBe("bank");
                    const type = (
                        {
                            salary: "employment",
                            rent: "rental",
                            transfer: "transfer",
                            ignored: "ignore",
                        } as Record<string, string>
                    )[c.source.transactionId];

                    return { ...c, target: type ? { type } : null };
                },
            );
        });
        const flow = await readCashFlow("owner", filters);
        expect(flow).toMatchObject({
            inflow: 1250,
            count: 3,
            coverage: { transfers: 1, ignored: 1 },
        });
        expect(flow.sources.map((s) => s.name)).toEqual([
            "Employment",
            "Rental income",
            "Other credits",
        ]);
    });
    it("applies account and literal description filters before aggregation", async () => {
        const calls = fixture([
            bank("match", -200, { description: "Fee 10%_" }),
            bank("01ARZ3NDEKTSV4RRFFQ69G5FA4", -300, {
                account_id: "other",
                description: "Fee 10%_",
            }),
            bank("other-description"),
        ]);
        expect(
            (
                await readCashFlow("owner", {
                    ...filters,
                    account: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                    search: "10%_",
                })
            ).outflow,
        ).toBe(2);
        expect(calls[0]?.filters).toContainEqual({
            column: "description",
            op: "ilike",
            value: "%10\\%\\_%",
        });
    });
    it("fails explicitly rather than returning truncated totals", async () => {
        fixture(Array.from({ length: 10001 }, (_, i) => bank(String(i))));
        await expect(readCashFlow("owner", filters)).rejects.toThrow(
            "Too many records",
        );
    });
    it("applies multi-account, effective-category and exact-time selections to all chart totals", async () => {
        fixture(
            [
                bank("rule", -200, {
                    merchant_name: "RAW BANK",
                    merchant: { identity: { brand: "Electricity" } },
                    date: "2026-10-02T08:00:00Z",
                }),
                bank("manual", -500, {
                    account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
                    date: "2026-10-02T08:00:00Z",
                }),
                bank("too-early", -900, { date: "2026-10-02T06:00:00Z" }),
                bank("01ARZ3NDEKTSV4RRFFQ69G5FA4", -1200, {
                    account_id: "other",
                }),
                bank("other-category", -800),
            ],
            [
                {
                    user: "owner",
                    user_redbark_id: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
                    account_id: "01ARZ3NDEKTSV4RRFFQ69G5FA3",
                    transaction_id: "manual",
                    category: "Medical",
                    is_transfer: false,
                },
            ],
            [
                {
                    id: "rule",
                    user: "owner",
                    name: "Utilities",
                    pattern: "Electricity",
                    category: "Utilities",
                    direction: "expense",
                    enabled: true,
                    is_transfer: false,
                },
            ],
        );
        const flow = await readCashFlow("owner", {
            ...filters,
            from: "2026-10-02T07:00:00Z",
            to: "2026-10-02T09:00:00Z",
            accounts: [
                "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                "01ARZ3NDEKTSV4RRFFQ69G5FA3",
            ],
            categories: ["Utilities", "Medical"],
        });
        expect(flow.count).toBe(2);
        expect(flow.outflow).toBe(7);
        expect(flow.categories.map((row) => row.name)).toEqual([
            "Medical",
            "Utilities",
        ]);
    });
});
