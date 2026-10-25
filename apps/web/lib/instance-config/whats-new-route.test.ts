import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { version } from "../../../../package.json";
import { WealthAccessError } from "../wealth/security";

const mocks = vi.hoisted(() => ({
    actor: vi.fn(),
    read: vi.fn(),
    save: vi.fn(),
    origin: vi.fn(),
    report: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/whats-new", () => ({
    readWhatsNewLastSeen: mocks.read,
    saveWhatsNewLastSeen: mocks.save,
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.actor,
    reportWealthFailure: mocks.report,
}));
vi.mock("@/lib/wealth/security", async (original) => ({
    ...(await original<typeof import("../wealth/security")>()),
    validConfiguredWealthOrigin: mocks.origin,
}));

import { GET, POST } from "../../app/api/whats-new/route";

const csrf = "a".repeat(128);
function request(token = csrf) {
    return new NextRequest("https://stash.test/api/whats-new", {
        method: "POST",
        headers: {
            origin: "https://stash.test",
            cookie: `csrfToken=${csrf}`,
            "x-portal-csrf-token": token,
        },
        body: JSON.stringify({
            userId: "someone-else",
            runningVersion: "999.0.0",
        }),
    });
}
beforeEach(() => {
    vi.resetAllMocks();
    mocks.actor.mockResolvedValue("account-a");
    mocks.origin.mockResolvedValue(true);
    mocks.read.mockResolvedValue("legacy");
});
it("reads account-scoped state using the installed version without external release checks", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
        runningVersion: version,
        lastSeenVersion: "legacy",
    });
    expect(mocks.read).toHaveBeenCalledWith("account-a", version);
});
it("dismisses the server version for the authenticated account, ignoring submitted identities and versions", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith("account-a", version);
    expect(await response.json()).toEqual({
        runningVersion: version,
        lastSeenVersion: version,
    });
});
it("requires authentication for reads and writes", async () => {
    mocks.actor.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect((await POST(request())).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
});
it("rejects missing CSRF tokens and foreign origins before writing", async () => {
    expect((await POST(request(""))).status).toBe(403);
    mocks.origin.mockResolvedValue(false);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
});
it("reports failures without exposing database details", async () => {
    mocks.read.mockRejectedValue(new Error("secret database detail"));
    mocks.save.mockRejectedValue(new Error("secret database detail"));
    for (const response of [await GET(), await POST(request())]) {
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("secret");
    }
    expect(mocks.report).toHaveBeenCalledWith(
            "whats_new",
            expect.anything(),
        );
});
