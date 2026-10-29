vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { DomainError } from "@repo/database/query";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "../auth/csrf-token";
import { WealthAccessError } from "./security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    write: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/payees/read", () => ({ readPayees: mocks.read }));
vi.mock("@repo/database/payees/write", () => ({ writePayee: mocks.write }));
const { GET, POST } = await import("../../app/api/payees/route");
const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const token = "a".repeat(128);
const post = (body: unknown, headers: Record<string, string> = {}) =>
    new NextRequest("https://stash.test/api/payees", {
        method: "POST",
        headers: {
            origin: "https://stash.test",
            "content-type": "application/json",
            cookie: `${CSRF_COOKIE_NAME}=${token}`,
            [PORTAL_CSRF_HEADER]: token,
            ...headers,
        },
        body: JSON.stringify(body),
    });
describe("payee API", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.user.mockResolvedValue("owner");
        vi.stubEnv("NEXTAUTH_URL", "https://stash.test");
        vi.stubEnv("STASH_PUBLIC_ORIGIN", "https://stash.test");
    });
    afterEach(() => vi.unstubAllEnvs());
    it("requires authentication before reading or writing", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect(
            (await GET(new Request("https://stash.test/api/payees"))).status,
        ).toBe(401);
        expect(
            (await POST(post({ action: "create", name: "Supplier" }))).status,
        ).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("reads only the session owner and returns public ids without shared caching", async () => {
        mocks.read.mockResolvedValue({
            payees: [
                { id, name: "Supplier", archivedAt: null, budgetItemCount: 2 },
            ],
            pagination: { page: 1, limit: 50, total: 1, hasMore: false },
        });
        const response = await GET(
            new Request("https://stash.test/api/payees?user=someone-else"),
        );
        expect(mocks.read).toHaveBeenCalledWith("owner", {
            search: "",
            status: "active",
            page: 1,
            limit: 50,
        });
        expect((await response.json()).payees[0].id).toBe(`payee_${id}`);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
    it.each(["limit=10000", "page=0", "status=missing"])(
        "rejects invalid listing %s",
        async (query) => {
            expect(
                (
                    await GET(
                        new Request(`https://stash.test/api/payees?${query}`),
                    )
                ).status,
            ).toBe(400);
            expect(mocks.read).not.toHaveBeenCalled();
        },
    );
    it.each<Record<string, string>>([
        { origin: "https://other.test" },
        { [PORTAL_CSRF_HEADER]: "bad" },
        { cookie: "" },
    ])("blocks origin/CSRF failures", async (headers) => {
        expect(
            (await POST(post({ action: "create", name: "Supplier" }, headers)))
                .status,
        ).toBe(403);
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("normalizes names and converts public ids before a write", async () => {
        mocks.write.mockResolvedValue({ id });
        const response = await POST(
            post({
                action: "rename",
                id: `payee_${id}`,
                name: "  Acme \t Water ",
            }),
        );
        expect(response.status).toBe(200);
        expect(mocks.write).toHaveBeenCalledWith("owner", {
            action: "rename",
            id,
            name: "Acme Water",
        });
    });
    it.each([
        { action: "create", name: " " },
        { action: "delete", id },
        { action: "create", name: "Supplier", user: "other" },
    ])("rejects malformed commands", async (body) => {
        expect((await POST(post(body))).status).toBe(400);
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("keeps actionable conflicts but hides database diagnostics", async () => {
        mocks.write.mockRejectedValueOnce(
            new DomainError("Archive this payee instead"),
        );
        const conflict = await POST(
            post({ action: "delete", id: `payee_${id}` }),
        );
        expect(conflict.status).toBe(409);
        expect(await conflict.text()).toContain("Archive");
        mocks.write.mockRejectedValueOnce(new Error("private SQL"));
        const failure = await POST(
            post({ action: "delete", id: `payee_${id}` }),
        );
        expect(failure.status).toBe(503);
        expect(await failure.text()).not.toContain("private SQL");
        expect(mocks.report).toHaveBeenCalledWith("payees", expect.anything());
    });
});
