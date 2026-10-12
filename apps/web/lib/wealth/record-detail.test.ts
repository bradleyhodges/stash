import type { IncomeState } from "@repo/database/income/types";
import type { SupabaseClient } from "@repo/database/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createSupabaseServiceClient: vi.fn(),
}));
vi.mock("@repo/database/wealth/asset-options", () => ({
    readAssetLoanOptions: vi.fn(async () => []),
}));
vi.mock("@repo/database/budget/read", () => ({ readBudgetPlan: vi.fn() }));
vi.mock("@repo/database/income/read", async (original) => ({
    ...(await original<typeof import("@repo/database/income/read")>()),
    readIncomeState: vi.fn(),
}));
const { readIncomeState } = await import("@repo/database/income/read");
const { readRecord } = await import("@repo/database/records/read");
const { createSupabaseServiceClient } = await import("@repo/database/server");

type Row = Record<string, unknown>;
let rows: Record<string, Row[]>;
let calls: { table: string; column: string; value: unknown }[];
let databaseError: string | null;

function client() {
    return {
        from(table: string) {
            const filters: ((row: Row) => boolean)[] = [];
            let from = 0,
                to = Number.POSITIVE_INFINITY;
            const value = (row: Row, column: string) =>
                column
                    .split(".")
                    .reduce<unknown>(
                        (result, key) =>
                            result && typeof result === "object"
                                ? (result as Row)[key]
                                : undefined,
                        row,
                    );
            const result = () => ({
                data: (rows[table] ?? [])
                    .filter((row) => filters.every((filter) => filter(row)))
                    .slice(from, to + 1),
                error: databaseError ? { code: databaseError } : null,
            });
            const query = {
                select: () => query,
                eq(column: string, expected: unknown) {
                    calls.push({ table, column, value: expected });
                    filters.push((row) => value(row, column) === expected);
                    return query;
                },
                is(column: string, expected: unknown) {
                    filters.push((row) => value(row, column) === expected);
                    return query;
                },
                order: () => query,
                limit(limit: number) {
                    to = limit - 1;
                    return query;
                },
                range(start: number, end: number) {
                    from = start;
                    to = end;
                    return query;
                },
                abortSignal: () => query,
                async maybeSingle() {
                    const r = result();
                    return { ...r, data: r.data[0] ?? null };
                },
                // biome-ignore lint/suspicious/noThenProperty: Supabase query builders are awaitable.
                then(
                    resolve: (response: ReturnType<typeof result>) => unknown,
                ) {
                    return Promise.resolve(result()).then(resolve);
                },
            };
            return query;
        },
    } as unknown as SupabaseClient;
}

beforeEach(() => {
    rows = {};
    calls = [];
    databaseError = null;
    vi.mocked(createSupabaseServiceClient).mockResolvedValue(client());
});

describe("direct financial record lookup", () => {
    it("opens an active rental even after its owned property is archived", async () => {
        rows.rental_income = [
            {
                id: "rental",
                user: "owner",
                deleted_at: null,
                property_id: "archived-home",
                name: "Tenancy",
                currency: "AUD",
            },
        ];
        rows.property = [
            {
                id: "archived-home",
                user: "owner",
                deleted_at: "2026-10-01",
                name: "Former home",
                currency: "AUD",
            },
        ];
        const collections = {
            employments: [],
            employers: [],
            rentals: [],
            rules: [],
            accounts: [],
            properties: [],
            stripeConnections: [],
        };
        vi.mocked(readIncomeState).mockResolvedValue({
            ...collections,
            preferences: {
                startOfWeek: 1,
                stripeEnabled: false,
                stripeHasKey: false,
            },
            references: collections,
            pagination: Object.fromEntries(
                Object.keys(collections).map((key) => [
                    key,
                    { page: 1, limit: 100, total: 0, hasMore: false },
                ]),
            ) as IncomeState["pagination"],
        });
        const detail = await readRecord("owner", "rental", "rental", client());
        expect(detail).toMatchObject({
            kind: "rental",
            record: {
                id: "rental",
                propertyId: "archived-home",
                propertyName: "Former home",
            },
        });
        rows.property[0].user = "someone-else";
        await expect(
            readRecord("owner", "rental", "rental", client()),
        ).rejects.toMatchObject({ status: 404 });
    });
    it("finds an owned property beyond a collection's first page by its actual ID", async () => {
        rows.property = Array.from({ length: 250 }, (_, i) => ({
            id: `property-${i}`,
            user: "owner",
            deleted_at: null,
            name: `Property ${i}`,
            currency: "AUD",
            loan1_linked_liability: null,
            loan2_linked_liability: null,
            loan3_linked_liability: null,
            loan4_linked_liability: null,
        }));
        const detail = await readRecord(
            "owner",
            "property",
            "property-249",
            client(),
        );
        expect(detail).toMatchObject({
            kind: "property",
            record: { id: "property-249", name: "Property 249" },
        });
        expect(calls).toContainEqual({
            table: "property",
            column: "id",
            value: "property-249",
        });
        expect(calls).toContainEqual({
            table: "property",
            column: "user",
            value: "owner",
        });
    });

    it.each([
        ["property", "property"],
        ["vehicle", "vehicle"],
        ["asset", "other_asset"],
        ["liability", "liability"],
        ["employment", "employment"],
        ["rental", "rental_income"],
        ["holding", "holding"],
        ["budget", "budget"],
        ["allocation", "budget_allocation"],
        ["goal", "wealth_goal"],
        ["super", "super_account"],
        ["stripe", "stripe_connection"],
    ] as const)("does not disclose another owner's %s", async (kind, table) => {
        rows[table] = [
            {
                id: "private",
                user: "someone-else",
                deleted_at: null,
                name: "Private record",
            },
        ];
        await expect(
            readRecord("owner", kind, "private", client()),
        ).rejects.toMatchObject({ status: 404 });
        await expect(
            readRecord("owner", kind, "missing", client()),
        ).rejects.toMatchObject({ status: 404 });
    });

    it.each([
        ["property", "property"],
        ["vehicle", "vehicle"],
        ["asset", "other_asset"],
        ["liability", "liability"],
        ["employment", "employment"],
        ["rental", "rental_income"],
        ["budget", "budget"],
        ["allocation", "budget_allocation"],
        ["goal", "wealth_goal"],
    ] as const)("rejects an archived %s", async (kind, table) => {
        rows[table] = [
            { id: "archived", user: "owner", deleted_at: "2026-10-01" },
        ];
        await expect(
            readRecord("owner", kind, "archived", client()),
        ).rejects.toMatchObject({ status: 404 });
    });

    it("requires an owned employment reference before showing a shared employer", async () => {
        rows.employer = [
            {
                id: "shared",
                user: null,
                deleted_at: null,
                legal_name: "Employer",
            },
        ];
        await expect(
            readRecord("owner", "employer", "shared", client()),
        ).rejects.toMatchObject({ status: 404 });
        rows.employment = [
            { id: "job", user: "owner", employer: "shared", deleted_at: null },
        ];
        await expect(
            readRecord("owner", "employer", "shared", client()),
        ).resolves.toMatchObject({
            record: { id: "shared", legalName: "Employer" },
        });
    });

    it("loads the selected bank account and retains its nickname", async () => {
        rows.redbark_account = [
            {
                id: "card",
                user: "owner",
                deleted_at: null,
                user_redbark: { user: "owner" },
                name: "Bank card",
                nickname: "Credit Card",
                currency: "AUD",
                redbark_balance: null,
            },
        ];
        await expect(
            readRecord("owner", "account", "card", client()),
        ).resolves.toMatchObject({
            record: { id: "card", name: "Credit Card" },
        });
        expect(calls).toContainEqual({
            table: "redbark_account",
            column: "id",
            value: "card",
        });
        await expect(
            readRecord("other", "account", "card", client()),
        ).rejects.toMatchObject({ status: 404 });
        rows.redbark_account.push({
            ...rows.redbark_account[0],
            user_redbark_id: "second-connection",
        });
        await expect(
            readRecord("owner", "account", "card", client()),
        ).rejects.toMatchObject({ status: 404 });
    });

    it.each(["", ".", "..", "a".repeat(129), "bad\u0000id"])(
        "rejects malformed IDs before querying: %s",
        async (id) => {
            await expect(
                readRecord("owner", "goal", id, client()),
            ).rejects.toMatchObject({ status: 404 });
            expect(calls).toHaveLength(0);
        },
    );

    it("treats malformed database IDs as unavailable, but preserves service failures", async () => {
        databaseError = "22P02";
        await expect(
            readRecord("owner", "goal", "bad-uuid", client()),
        ).rejects.toMatchObject({ status: 404 });
        databaseError = "57014";
        await expect(
            readRecord("owner", "goal", "valid-id", client()),
        ).rejects.toThrow("database_57014");
    });
});
