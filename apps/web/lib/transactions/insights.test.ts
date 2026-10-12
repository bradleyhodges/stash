import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ client: vi.fn(), classify: vi.fn() }));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: mocks.client,
}));
vi.mock("@repo/database/income/receipts", async () => ({
    ...(await vi.importActual<typeof import("@repo/database/income/receipts")>(
        "@repo/database/income/receipts",
    )),
    classifyIncomeCandidates: mocks.classify,
}));
const { readCashFlow } = await import("@repo/database/transactions/insights");
type Row = Record<string, unknown>;
type Filter = { column: string; op: string; value: unknown };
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
    mocks.client.mockResolvedValue({
        from(table: string) {
            const filters: Filter[] = [],
                order: string[] = [];
            let start = 0,
                end = 499;
            const query = {
                select: () => query,
                eq: (column: string, value: unknown) => {
                    filters.push({ column, value, op: "eq" });
                    return query;
                },
                is: (column: string, value: unknown) => {
                    filters.push({ column, value, op: "eq" });
                    return query;
                },
                in: (column: string, value: unknown[]) => {
                    filters.push({ column, value, op: "in" });
                    return query;
                },
                gte: (column: string, value: string) => {
                    filters.push({ column, value, op: "gte" });
                    return query;
                },
                lt: (column: string, value: string) => {
                    filters.push({ column, value, op: "lt" });
                    return query;
                },
                ilike: (column: string, value: string) => {
                    if (!column.startsWith("search_merchant."))
                        filters.push({ column, value, op: "ilike" });
                    return query;
                },
                or: (value: string) => {
                    const quoted =
                        /^description\.ilike\.("(?:[^"\\]|\\.)*")/.exec(
                            value,
                        )?.[1];
                    if (!quoted) throw new Error("Invalid search filter");
                    filters.push({
                        column: "description",
                        value: JSON.parse(quoted),
                        op: "ilike",
                    });
                    return query;
                },
                order: (column: string) => {
                    order.push(column);
                    return query;
                },
                range: (from: number, to: number) => {
                    start = from;
                    end = to;
                    return query;
                },
                abortSignal: () => query,
                // biome-ignore lint/suspicious/noThenProperty: Supabase queries are intentionally PromiseLike.
                then(
                    resolve: (result: { data: Row[]; error: null }) => unknown,
                ) {
                    calls.push({ table, filters, start, order });
                    const selected = (tables[table] ?? []).filter((row) =>
                        filters.every((f) => {
                            const value = f.column
                                .split(".")
                                .reduce<unknown>(
                                    (r, col) => (r as Row)?.[col],
                                    row,
                                );
                            if (f.op === "in")
                                return (f.value as unknown[]).includes(value);
                            if (f.op === "gte")
                                return String(value) >= String(f.value);
                            if (f.op === "lt")
                                return String(value) < String(f.value);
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
                    return Promise.resolve(
                        resolve({
                            data: selected.slice(start, end + 1),
                            error: null,
                        }),
                    );
                },
            };
            return query;
        },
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
        mocks.classify.mockImplementation(async (_db, _user, candidates) =>
            candidates.map((c: Row) => ({ ...c, target: null })),
        );
    });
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
