vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CSRF_COOKIE_NAME, PORTAL_CSRF_HEADER } from "../auth/csrf-token";
import { WealthAccessError } from "../wealth/security";

const mocks = vi.hoisted(() => ({
    owner: vi.fn(),
    state: vi.fn(),
    receipts: vi.fn(),
    command: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.owner,
    reportWealthFailure: mocks.report,
}));
vi.mock("@/lib/income/server", () => ({
    readIncomeState: mocks.state,
    readIncomeReceipts: mocks.receipts,
    executeIncomeCommand: mocks.command,
}));
const { GET, POST } = await import("../../app/api/income/route");
const token = "a".repeat(128);
const payload = {
    requestId: "07589a4a-ec61-4667-9679-51c8ddfa84a1",
    action: "preference.weekStart",
    startOfWeek: 0,
};
function request(
    body: unknown = payload,
    overrides: Record<string, string> = {},
) {
    return new NextRequest("https://stash.example/api/income", {
        method: "POST",
        headers: {
            origin: "https://stash.example",
            "content-type": "application/json",
            cookie: `${CSRF_COOKIE_NAME}=${token}`,
            [PORTAL_CSRF_HEADER]: token,
            ...overrides,
        },
        body: JSON.stringify(body),
    });
}
describe("income HTTP boundary", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.owner.mockResolvedValue("verified-owner");
        mocks.command.mockResolvedValue({
            success: true,
            id: "verified-owner",
        });
        mocks.receipts.mockResolvedValue({ receipts: [] });
        mocks.state.mockResolvedValue({ employments: [] });
    });
    it("uses verified session owner and no-store responses", async () => {
        const response = await POST(request());
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(mocks.command).toHaveBeenCalledWith("verified-owner", payload);
    });
    it.each<Record<string, string>>([
        { origin: "" },
        { origin: "https://evil.example" },
        { cookie: "" },
        { [PORTAL_CSRF_HEADER]: "b".repeat(128) },
    ])(
        "requires actual same-origin cookie CSRF evidence %o",
        async (headers) => {
            expect((await POST(request(payload, headers))).status).toBe(403);
            expect(mocks.command).not.toHaveBeenCalled();
        },
    );
    it("rejects unauthenticated access before database work", async () => {
        mocks.owner.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect(
            (await GET(new NextRequest("https://stash.example/api/income")))
                .status,
        ).toBe(401);
        expect(mocks.state).not.toHaveBeenCalled();
    });
    it("rejects oversized streams and injected ownership", async () => {
        expect(
            (await POST(request({ ...payload, extra: "x".repeat(17000) })))
                .status,
        ).toBe(413);
        expect(
            (await POST(request({ ...payload, user: "victim" }))).status,
        ).toBe(400);
        expect(mocks.command).not.toHaveBeenCalled();
    });
    it("scopes default provider and explicit test-mode filters", async () => {
        await GET(
            new NextRequest(
                "https://stash.example/api/income?view=receipts&from=2026-10-01&to=2026-10-09",
            ),
        );
        expect(mocks.receipts).toHaveBeenCalledWith(
            "verified-owner",
            expect.objectContaining({ provider: "bank", mode: "live" }),
        );
        await GET(
            new NextRequest(
                "https://stash.example/api/income?view=receipts&from=2026-10-01&to=2026-10-09&provider=stripe&mode=test",
            ),
        );
        expect(mocks.receipts).toHaveBeenLastCalledWith(
            "verified-owner",
            expect.objectContaining({ provider: "stripe", mode: "test" }),
        );
    });
    it("does not disclose raw failure details", async () => {
        mocks.command.mockRejectedValue(new Error("raw secret SQL"));
        const response = await POST(request());
        expect(response.status).toBe(503);
        expect(JSON.stringify(await response.json())).not.toContain(
            "raw secret",
        );
        expect(mocks.report).toHaveBeenCalledWith(
            "income_request",
            expect.anything(),
        );
    });
});
