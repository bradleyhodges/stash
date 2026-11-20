import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { WealthAccessError } from "./security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    write: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/wealth/calendar-preferences", () => ({
    readCalendarPreferences: mocks.read,
    saveCalendarPreferences: mocks.write,
}));

const { GET, POST } = await import(
    "../../app/api/wealth/calendar-preferences/route"
);
const preferences = { startMonth: 7, startDay: 1, timeZone: "Australia/Perth" };
const token = "a".repeat(128);

/** Construct authenticated requests without coupling payload ownership to the caller. */
const post = (
    payload: unknown = preferences,
    headers: Record<string, string> = {},
) =>
    new NextRequest("https://stash.test/api/wealth/calendar-preferences", {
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

beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("owner");
    mocks.read.mockResolvedValue(preferences);
    mocks.write.mockResolvedValue(preferences);
});

it("authenticates both reads and writes before accessing preferences", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect((await POST(post())).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
});

it("reads and saves only for the session owner, without shared caching", async () => {
    const response = await GET();
    expect(await response.json()).toEqual(preferences);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(mocks.read).toHaveBeenCalledWith("owner");
    expect((await POST(post())).status).toBe(200);
    expect(mocks.write).toHaveBeenCalledWith("owner", preferences);
});

it.each<Record<string, string>>([
    { Origin: "https://foreign.test" },
    { "x-portal-csrf-token": "b".repeat(128) },
    { Cookie: "" },
])("rejects invalid CSRF evidence: %j", async (headers) => {
    expect((await POST(post(preferences, headers))).status).toBe(403);
    expect(mocks.write).not.toHaveBeenCalled();
});

it.each([
    {},
    { ...preferences, user: "other" },
    { ...preferences, startMonth: "7" },
    { ...preferences, startMonth: 2, startDay: 29 },
    { ...preferences, timeZone: "invalid" },
])("rejects malformed and owner-supplied payloads: %j", async (payload) => {
    expect((await POST(post(payload))).status).toBe(400);
    expect(mocks.write).not.toHaveBeenCalled();
});

it("bounds request size and requires JSON", async () => {
    expect((await POST(post("a".repeat(17_000)))).status).toBe(413);
    expect(
        (await POST(post(preferences, { "Content-Type": "text/plain" })))
            .status,
    ).toBe(415);
    expect(mocks.write).not.toHaveBeenCalled();
});

it("reports failures without exposing database diagnostics", async () => {
    mocks.read.mockRejectedValue(new Error("secret SQL"));
    mocks.write.mockRejectedValue(new Error("secret SQL"));
    for (const response of [await GET(), await POST(post())]) {
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("secret");
    }
    expect(mocks.report).toHaveBeenCalledWith(
        "calendar-preferences",
        expect.anything(),
    );
});
