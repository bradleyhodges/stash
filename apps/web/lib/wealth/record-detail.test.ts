import type { IncomeState } from "@repo/database/income/types";
import {
    closeNativeFixtures,
    type NativeCall,
    nativeTableFixture,
} from "@repo/database/tests/native-table-fixture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createDatabaseClient: vi.fn(),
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

type Row = Record<string, unknown>;
let rows: Record<string, Row[]>;
let calls: NativeCall[];
let databaseError: string | null;
const testId = (value: number) => value.toString().padStart(26, "0");

async function client() {
    const fixture = await nativeTableFixture(rows);
    calls = fixture.calls;
    if (databaseError) {
        const error = Object.assign(new Error(`database_${databaseError}`), {
            code: databaseError,
        });
        vi.spyOn(fixture.db.$client, "unsafe").mockImplementation(() => {
            throw error;
        });
    }

    return fixture.db;
}

beforeEach(() => {
    rows = {};
    calls = [];
    databaseError = null;
});

describe("direct financial record lookup", () => {
    it("opens an active rental even after its owned property is archived", async () => {
        rows.rental_income = [
            {
                id: testId(1),
                user: "owner",
                deleted_at: null,
                property_id: testId(2),
                name: "Tenancy",
                currency: "AUD",
            },
        ];
        rows.property = [
            {
                id: testId(2),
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
                stripeAvailable: true,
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
        const detail = await readRecord(
            "owner",
            "rental",
            testId(1),
            await client(),
        );
        expect(detail).toMatchObject({
            kind: "rental",
            record: {
                id: testId(1),
                propertyId: testId(2),
                propertyName: "Former home",
            },
        });
        rows.property[0].user = "someone-else";
        await expect(
            readRecord("owner", "rental", testId(1), await client()),
        ).rejects.toMatchObject({ status: 404 });
    });
    it("finds an owned property beyond a collection's first page by its actual ID", async () => {
        rows.property = Array.from({ length: 250 }, (_, i) => ({
            id: testId(i),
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
            testId(249),
            await client(),
        );
        expect(detail).toMatchObject({
            kind: "property",
            record: { id: testId(249), name: "Property 249" },
        });
        expect(
            calls.find((call) => call.table === "property")?.params,
        ).toContain(testId(249));
        expect(
            calls.find((call) => call.table === "property")?.params,
        ).toContain("owner");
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
                id: testId(300),
                user: "someone-else",
                deleted_at: null,
                name: "Private record",
            },
        ];
        await expect(
            readRecord("owner", kind, testId(300), await client()),
        ).rejects.toMatchObject({ status: 404 });
        await expect(
            readRecord("owner", kind, testId(301), await client()),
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
            { id: testId(302), user: "owner", deleted_at: "2026-10-01" },
        ];
        await expect(
            readRecord("owner", kind, testId(302), await client()),
        ).rejects.toMatchObject({ status: 404 });
    });

    it("requires an owned employment reference before showing a shared employer", async () => {
        rows.employer = [
            {
                id: testId(303),
                user: null,
                deleted_at: null,
                legal_name: "Employer",
            },
        ];
        await expect(
            readRecord("owner", "employer", testId(303), await client()),
        ).rejects.toMatchObject({ status: 404 });
        rows.employment = [
            {
                id: testId(304),
                user: "owner",
                employer: testId(303),
                deleted_at: null,
            },
        ];
        await expect(
            readRecord("owner", "employer", testId(303), await client()),
        ).resolves.toMatchObject({
            record: { id: testId(303), legalName: "Employer" },
        });
    });

    it("loads the selected bank account and retains its nickname", async () => {
        rows.redbark_account = [
            {
                id: testId(305),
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
            readRecord("owner", "account", testId(305), await client()),
        ).resolves.toMatchObject({
            record: { id: testId(305), name: "Credit Card" },
        });
        expect(
            calls.find((call) => call.table === "redbark_account")?.params,
        ).toContain(testId(305));
        await expect(
            readRecord("other", "account", testId(305), await client()),
        ).rejects.toMatchObject({ status: 404 });
        rows.redbark_account.push({
            ...rows.redbark_account[0],
            user_redbark_id: testId(306),
        });
        await expect(
            readRecord("owner", "account", testId(305), await client()),
        ).rejects.toMatchObject({ status: 404 });
    });

    it.each(["", ".", "..", "a".repeat(129), "bad\u0000id"])(
        "rejects malformed IDs before querying: %s",
        async (id) => {
            await expect(
                readRecord("owner", "goal", id, await client()),
            ).rejects.toMatchObject({ status: 404 });
            expect(calls).toHaveLength(0);
        },
    );

    it("treats malformed database IDs as unavailable, but preserves service failures", async () => {
        databaseError = "22P02";
        await expect(
            readRecord("owner", "goal", "bad-uuid", await client()),
        ).rejects.toMatchObject({ status: 404 });
        databaseError = "57014";
        await expect(
            readRecord("owner", "goal", testId(307), await client()),
        ).rejects.toThrow("database_57014");
    });
});

afterEach(closeNativeFixtures);
