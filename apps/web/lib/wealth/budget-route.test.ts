vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { DomainError } from "@repo/database/query";
import { privateBudgetCommand } from "@repo/database/records/wire/budget";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "../auth/csrf-token";
import { budgetPlanCommandSchema } from "./budget-schemas";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    write: vi.fn(),
    report: vi.fn(),
    query: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/server", () => ({
    createDatabaseClient: () => ({
        $client: {
            begin: (
                mode: string,
                read: (transaction: { unsafe: typeof mocks.query }) => unknown,
            ) => {
                expect(mode).toBe("isolation level repeatable read read only");
                return read({ unsafe: mocks.query });
            },
        },
    }),
}));
vi.mock("@repo/database/budget-matching/read", () => ({
    readBillMatchingProjection: () => ({
        statuses: new Map(),
        automaticPaymentDates: new Map(),
    }),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/budget/read", () => ({ readBudgetPlan: mocks.read }));
vi.mock("@repo/database/budget/write", () => ({
    writeBudgetPlan: mocks.write,
}));
const { GET, POST } = await import("../../app/api/budget/plan/route");
const { WealthAccessError } = await import("./security");
const request = (query = "asOf=2026-10-09") =>
    new Request(`https://stash.test/api/budget/plan?${query}`);
describe("budget plan API", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.user.mockResolvedValue("owner");
    });
    it("authenticates before reading", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect((await GET(request())).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it.each(["", "asOf=invalid", "asOf=2026-02-31"])(
        "rejects invalid date %s",
        async (query) => {
            expect((await GET(request(query))).status).toBe(400);
            expect(mocks.read).not.toHaveBeenCalled();
        },
    );
    it("uses session ownership, passes cancellation and prevents shared caching", async () => {
        mocks.read.mockResolvedValue({
            entries: [],
            allocations: [],
            accounts: [],
            goals: [],
        });
        const req = request("asOf=2026-10-09&user=someone-else");
        const response = await GET(req);
        expect(mocks.read).toHaveBeenCalledWith(
            "owner",
            "2026-10-09",
            undefined,
            req.signal,
        );
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("vary")).toBe("Cookie");
    });
    it("does not expose database diagnostics", async () => {
        mocks.read.mockRejectedValue(new Error("sensitive detail"));
        const response = await GET(request());
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("sensitive");
        expect(mocks.report).toHaveBeenCalledWith(
            "budget_plan",
            expect.anything(),
        );
    });

    it("returns the calculated monthly repayment for a credit card in the plan", async () => {
        // Exercise the production plan reader and JSON response with a stored credit-card rule.
        const { readBudgetPlan } = await vi.importActual<
            typeof import("@repo/database/budget/read")
        >("@repo/database/budget/read");
        mocks.read.mockImplementationOnce(readBudgetPlan);
        mocks.query.mockImplementation((statement: string) => {
            if (statement.includes("from stash.instance_config"))
                return [{ currency: "AUD" }];
            if (statement.includes('from stash."liability"'))
                return [
                    {
                        data: [
                            {
                                id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
                                name: "Fixture card",
                                type: "credit_card",
                                balance_source: "manual",
                                currency: "AUD",
                                start_balance: 2000,
                                current_balance: 1500.2,
                                credit_minimum_percentage: 2.5,
                                credit_minimum_floor: 30,
                                wealth_frequency: "month",
                                linked_account: null,
                            },
                        ],
                    },
                ];

            return [];
        });

        const response = await GET(request("asOf=2026-11-27"));

        expect(mocks.report).not.toHaveBeenCalled();
        expect(response.status).toBe(200);
        expect((await response.json()).entries).toMatchObject([
            { source: "liability", amount: 37.51, frequency: "month" },
        ]);
    });
});

describe("budget allocation mutations", () => {
    afterEach(() => vi.unstubAllEnvs());
    const token = "a".repeat(128);
    const body = {
        action: "assignment.save",
        requestId: "66f3424a-349c-459f-81d4-bbfc224a2c62",
        assignment: {
            sourceKey: "budget:budget_01ARZ3NDEKTSV4RRFFQ69G5FAV",
            category: "Utilities",
            merchant: "Supplier",
            accountId: null,
            fundingSourceKey: null,
        },
    };
    const post = (data: unknown = body, headers: Record<string, string> = {}) =>
        new NextRequest("https://stash.test/api/budget/plan", {
            method: "POST",
            headers: {
                origin: "https://stash.test",
                "content-type": "application/json",
                cookie: `${CSRF_COOKIE_NAME}=${token}`,
                [PORTAL_CSRF_HEADER]: token,
                ...headers,
            },
            body: JSON.stringify(data),
        });
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubEnv("STASH_PUBLIC_ORIGIN", "https://stash.test");
        mocks.user.mockResolvedValue("owner");
        mocks.write.mockResolvedValue({
            success: true,
            id: "budget:01ARZ3NDEKTSV4RRFFQ69G5FAV",
        });
    });
    it("requires authentication and matching origin and CSRF", async () => {
        mocks.user.mockRejectedValueOnce(new WealthAccessError("Sign in", 401));
        expect((await POST(post())).status).toBe(401);
        expect(
            (await POST(post(body, { origin: "https://evil.test" }))).status,
        ).toBe(403);
        expect(
            (await POST(post(body, { [PORTAL_CSRF_HEADER]: "b".repeat(128) })))
                .status,
        ).toBe(403);
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("accepts boolean preference patches and rejects empty, coerced or foreign-owner settings", async () => {
        const preference = {
            action: "preferences.save",
            requestId: body.requestId,
        };
        for (const value of [
            { showCents: false },
            { showCategoryTotals: true },
            { visibleColumns: [] },
            { paydaySource: "all:fortnight" },
            { paydaySource: "all:month" },
        ]) {
            expect((await POST(post({ ...preference, ...value }))).status).toBe(
                200,
            );
            expect(mocks.write).toHaveBeenLastCalledWith("owner", {
                ...preference,
                ...value,
            });
        }
        for (const value of [
            {},
            { showCents: "false" },
            { showCategoryTotals: null },
            { showCents: false, user: "other" },
            { paydaySource: "all:week" },
            { paydaySource: null },
            { paydaySource: "liability:123" },
        ]) {
            expect((await POST(post({ ...preference, ...value }))).status).toBe(
                400,
            );
        }
    });
    it("validates bounded JSON and uses only the session owner", async () => {
        expect((await POST(post({ ...body, user: "other" }))).status).toBe(400);
        expect(
            (
                await POST(
                    post(
                        { huge: "x".repeat(1_048_576) },
                        { "content-length": "2" },
                    ),
                )
            ).status,
        ).toBe(413);
        const response = await POST(post());
        expect(response.status).toBe(200);
        expect(mocks.write).toHaveBeenCalledExactlyOnceWith("owner", {
            ...body,
            assignment: {
                ...body.assignment,
                sourceKey: "budget:01ARZ3NDEKTSV4RRFFQ69G5FAV",
            },
        });
        expect(await response.json()).toEqual({
            success: true,
            id: body.assignment.sourceKey,
        });
        expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
    it("accepts a complete fifty-item draft larger than the normal mutation limit", async () => {
        const items = Array.from({ length: 50 }, (_, i) => ({
            sourceKey: `budget:budget_01ARZ3NDEKTSV4RRFFQ69${String(i).padStart(5, "0")}`,
            category: "Utilities",
            merchant: "A provider with a readable name",
            accountId: null,
            fundingSourceKey: null,
            priority: "flexible",
            budget: {
                id: `budget_01ARZ3NDEKTSV4RRFFQ69${String(i).padStart(5, "0")}`,
                name: `Household recurring expense ${i}`,
                direction: "expense",
                amount: 123.45,
                currency: "AUD",
                frequency: "month",
                nextDue: "2026-10-01",
            },
        }));
        const draft = {
            action: "items.save",
            requestId: body.requestId,
            expectedRevision: "initial",
            items,
            categoryOrder: ["Utilities"],
            itemOrder: items.map((i) => i.sourceKey),
        };
        expect(Buffer.byteLength(JSON.stringify(draft))).toBeGreaterThan(
            16_384,
        );
        expect((await POST(post(draft))).status).toBe(200);
        expect(mocks.write).toHaveBeenCalledExactlyOnceWith(
            "owner",
            privateBudgetCommand(budgetPlanCommandSchema.parse(draft)),
        );
    });
    it("reports safe validation errors and hides unexpected database diagnostics", async () => {
        mocks.write.mockRejectedValueOnce(
            new DomainError("Choose an available account", 400),
        );
        expect((await POST(post())).status).toBe(400);
        mocks.write.mockRejectedValueOnce(
            new Error("secret connection detail"),
        );
        const response = await POST(post());
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("secret");
        expect(mocks.report).toHaveBeenCalledWith(
            "budget_allocation",
            expect.anything(),
        );
    });
});
