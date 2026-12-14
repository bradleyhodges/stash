import { DomainError } from "@repo/database/query";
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

vi.mock("@repo/database/transactions/category-settings", () => ({
    readCategorySettings: mocks.read,
    writeCategorySettings: mocks.write,
}));

const { GET, POST } = await import("../../app/api/wealth/categories/route");
const token = "a".repeat(128);
const group = {
    action: "save",
    name: "Projects",
    parentId: null,
    colour: null,
    icon: null,
    tablerIcon: null,
};

/** Builds an editor request with a valid same-origin session unless a test overrides the headers. */
const post = (
    payload: unknown = group,
    headers: Record<string, string> = {},
): NextRequest =>
    new NextRequest("https://stash.test/api/wealth/categories", {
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
    mocks.read.mockResolvedValue([]);
    mocks.write.mockResolvedValue([{ name: group.name, categories: [] }]);
});

it("requires a session before accessing the owner's catalogue", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect((await POST(post())).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
});

it("returns a private catalogue and applies edits only to the current owner", async () => {
    const read = await GET();
    const saved = await POST(post({ ...group, name: " Projects " }));

    expect(mocks.read).toHaveBeenCalledWith("owner");
    expect(mocks.write).toHaveBeenCalledWith("owner", group);
    expect(await saved.json()).toEqual([{ name: group.name, categories: [] }]);

    for (const response of [read, saved]) {
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("vary")).toBe("Cookie");
    }
});

it("rejects a foreign origin or an invalid CSRF token", async () => {
    expect(
        (await POST(post(group, { Origin: "https://foreign.test" }))).status,
    ).toBe(403);
    expect(
        (await POST(post(group, { "x-portal-csrf-token": "b".repeat(128) })))
            .status,
    ).toBe(403);
    expect(mocks.write).not.toHaveBeenCalled();
});

it.each([
    { ...group, user: "someone-else" },
    { ...group, icon: "<img>" },
    { ...group, tablerIcon: "constructor" },
    { ...group, name: " " },
    { action: "link", sourceId: "raw", categoryId: "raw" },
    { action: "delete", id: "raw" },
])("rejects invalid category commands %j", async (payload) => {
    expect((await POST(post(payload))).status).toBe(400);
    expect(mocks.write).not.toHaveBeenCalled();
});

it("keeps a duplicate name actionable and unexpected failures private", async () => {
    mocks.write.mockRejectedValueOnce(new DomainError("Duplicate name"));
    const conflict = await POST(post());

    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ error: "Duplicate name" });

    mocks.read.mockRejectedValueOnce(new Error("private details"));
    const failure = await GET();
    expect(failure.status).toBe(503);
    expect(await failure.text()).not.toContain("private details");
    expect(mocks.report).toHaveBeenCalledWith("categories", expect.any(Error));
});
