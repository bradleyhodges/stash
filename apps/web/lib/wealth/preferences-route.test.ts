vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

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
vi.mock("@repo/database/wealth/preferences", () => ({
    readWealthPreferences: mocks.read,
    saveWealthPreferences: mocks.write,
}));
const { GET, POST } = await import("../../app/api/wealth/preferences/route");
const token = "a".repeat(128);
function post(
    payload: unknown = { useHistoricalRateScenarios: false },
    headers: Record<string, string> = {},
) {
    return new NextRequest("https://stash.test/api/wealth/preferences", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: `csrfToken=${token}`,
            "x-portal-csrf-token": token,
            Origin: "https://stash.test",
            ...headers,
        },
        body: JSON.stringify(payload),
    });
}
beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("owner");
    mocks.read.mockResolvedValue({ useHistoricalRateScenarios: true });
    mocks.write.mockResolvedValue({ useHistoricalRateScenarios: false });
});
it("authenticates before reading or writing preferences", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect((await POST(post())).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
});
it("reads only the session owner's preferences without shared caching", async () => {
    const response = await GET();
    expect(await response.json()).toEqual({ useHistoricalRateScenarios: true });
    expect(mocks.read).toHaveBeenCalledWith("owner");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
});
it("rejects foreign origins and invalid CSRF evidence", async () => {
    expect(
        (await POST(post(undefined, { Origin: "https://foreign.test" })))
            .status,
    ).toBe(403);
    expect(
        (
            await POST(
                post(undefined, { "x-portal-csrf-token": "b".repeat(128) }),
            )
        ).status,
    ).toBe(403);
    expect(mocks.write).not.toHaveBeenCalled();
});
it.each([
    {},
    { useHistoricalRateScenarios: "false" },
    { useHistoricalRateScenarios: null },
    { useHistoricalRateScenarios: false, user: "other" },
])("rejects malformed or owner-supplied payloads: %j", async (payload) => {
    expect((await POST(post(payload))).status).toBe(400);
    expect(mocks.write).not.toHaveBeenCalled();
});
it("saves an explicit false for the authenticated owner", async () => {
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(mocks.write).toHaveBeenCalledWith("owner", {
        useHistoricalRateScenarios: false,
    });
    expect(await response.json()).toEqual({
        useHistoricalRateScenarios: false,
    });
});
it("reports read and save failures without leaking diagnostics", async () => {
    mocks.read.mockRejectedValue(new Error("secret SQL"));
    mocks.write.mockRejectedValue(new Error("secret SQL"));
    for (const response of [await GET(), await POST(post())]) {
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("secret");
    }
    expect(mocks.report).toHaveBeenCalledWith("preferences", expect.anything());
});
