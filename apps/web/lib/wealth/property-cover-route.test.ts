vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

import { WealthAccessError } from "./security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
    report: vi.fn(),
}));
vi.mock("./server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("./property-cover-server", () => ({
    readPropertyCover: mocks.read,
    savePropertyCover: mocks.save,
    removePropertyCover: mocks.remove,
}));
const { GET, PUT, DELETE } = await import(
    "../../app/api/properties/[id]/cover/route"
);
const propertyId = "01M4QMYT73B7FANB0FQAXJ26CM";
const context = { params: Promise.resolve({ id: `property_${propertyId}` }) };
const token = "a".repeat(128);
function request(method = "GET", headers = {}) {
    return new NextRequest(
        `https://stash.test/api/properties/property_${propertyId}/cover`,
        {
            method,
            headers: {
                Origin: "https://stash.test",
                Cookie: `csrfToken=${token}`,
                "x-portal-csrf-token": token,
                ...headers,
            },
        },
    );
}
beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("owner");
    mocks.read.mockResolvedValue(new Blob(["image"]));
    mocks.save.mockResolvedValue({
        coverPhotoUrl: `/api/properties/property_${propertyId}/cover?v=1`,
    });
    mocks.remove.mockResolvedValue({ coverPhotoUrl: null });
});
it("authenticates all operations before photo access", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    for (const handler of [GET, PUT, DELETE])
        expect((await handler(request(), context)).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
});
it("checks origin and cookie-bound CSRF on upload and removal", async () => {
    for (const handler of [PUT, DELETE]) {
        expect(
            (
                await handler(
                    request("PUT", { Origin: "https://foreign.test" }),
                    context,
                )
            ).status,
        ).toBe(403);
        expect(
            (
                await handler(
                    request("PUT", { "x-portal-csrf-token": "b".repeat(128) }),
                    context,
                )
            ).status,
        ).toBe(403);
    }
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
});
it("serves private images without optimizer or public cache access", async () => {
    const response = await GET(request(), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mocks.read).toHaveBeenCalledWith("owner", propertyId);
});
it("passes only the verified owner to mutation handlers", async () => {
    const upload = request("PUT");
    expect((await PUT(upload, context)).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith("owner", propertyId, upload);
    expect((await DELETE(request("DELETE"), context)).status).toBe(200);
    expect(mocks.remove).toHaveBeenCalledWith("owner", propertyId);
});
it("rejects bare and wrong-resource photo IDs before accessing storage", async () => {
    for (const id of [propertyId, `account_${propertyId}`, "property_remote"]) {
        for (const handler of [GET, PUT, DELETE]) {
            const response = await handler(request(), {
                params: Promise.resolve({ id }),
            });
            expect(response.status).toBe(400);
        }
    }
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
});
it("returns safe errors for missing properties and infrastructure failures", async () => {
    mocks.read.mockRejectedValue(
        new WealthAccessError("Property is unavailable", 404),
    );
    expect((await GET(request(), context)).status).toBe(404);
    mocks.save.mockRejectedValue(new Error("database credentials"));
    const response = await PUT(request("PUT"), context);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("credentials");
});
