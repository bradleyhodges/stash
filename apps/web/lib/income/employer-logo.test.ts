import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ one: vi.fn() }));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: () => ({}) }));
vi.mock("@repo/database/drizzle/query", async (original) => ({
    ...(await original<typeof import("@repo/database/drizzle/query")>()),
    queryOne: mocks.one,
}));

import { employerLogo } from "./employer-logo";

beforeEach(() => vi.resetAllMocks());
it("does not load artwork when the owned employment lookup finds no accessible employer", async () => {
    mocks.one.mockResolvedValue(null);
    expect(await employerLogo("owner", "employer")).toBeNull();
    expect(mocks.one).toHaveBeenCalledTimes(1);
});
it("returns existing cached artwork for an accessible employer", async () => {
    const logo = {
        merchantId: "merchant",
        content: Buffer.from("bytes"),
        content_type: "image/png",
        sha512: "hash",
    };
    mocks.one
        .mockResolvedValueOnce({ domain: "example.com", au_abn: null })
        .mockResolvedValueOnce(logo);
    expect(await employerLogo("owner", "employer")).toEqual({
        ...logo,
        content: "\\x6279746573",
    });
    expect(mocks.one).toHaveBeenCalledTimes(2);
});
it("does not look up unidentifiable employers and hides database failure details", async () => {
    mocks.one.mockResolvedValueOnce({ domain: null, au_abn: null });
    expect(await employerLogo("owner", "employer")).toBeNull();
    mocks.one.mockRejectedValueOnce(new Error("secret"));
    await expect(employerLogo("owner", "employer")).rejects.toThrow(
        "employer_access_failed",
    );
});
