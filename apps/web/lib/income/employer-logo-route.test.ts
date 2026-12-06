import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    session: vi.fn(),
    logo: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@repo/auth", () => ({ getSession: mocks.session }));
vi.mock("@/lib/income/employer-logo", () => ({ employerLogo: mocks.logo }));
vi.mock("@repo/observability/error", () => ({
    captureSentryException: mocks.report,
}));

import { GET } from "../../app/api/employers/[id]/logo/route";

const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const context = { params: Promise.resolve({ id: `employer_${id}` }) };
beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue({ user: { id: "owner" } });
});
it("requires a session before reading any employer artwork", async () => {
    mocks.session.mockResolvedValue(null);
    expect(
        (
            await GET(
                new Request("https://stash.test/api/employers/employer/logo"),
                context,
            )
        ).status,
    ).toBe(401);
    expect(mocks.logo).not.toHaveBeenCalled();
});
it("rechecks employer ownership before honouring a cached ETag", async () => {
    const hash = "a".repeat(128);
    const request = new Request(
        "https://stash.test/api/employers/employer/logo",
        { headers: { "if-none-match": `"${hash}"` } },
    );
    mocks.logo.mockResolvedValue({
        merchantId: id,
        content: `\\x${"aa".repeat(12)}`,
        content_type: "image/png",
        sha512: hash,
    });
    const allowed = await GET(request, context);
    expect(allowed.status).toBe(304);
    expect(allowed.headers.get("cache-control")).toBe("private, no-cache");
    expect(mocks.logo).toHaveBeenCalledWith("owner", id);
    mocks.logo.mockResolvedValue(null);
    expect((await GET(request, context)).status).toBe(404);
});
it("returns a safe error response when the cache cannot be read", async () => {
    mocks.logo.mockRejectedValue(new Error("private database diagnostics"));
    const response = await GET(
        new Request("https://stash.test/api/employers/employer/logo"),
        context,
    );
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("");
});

it("catches corrupt artwork rejected asynchronously by private image serving", async () => {
    mocks.logo.mockResolvedValue({
        merchantId: id,
        content: "invalid",
        content_type: "image/png",
        sha512: "a".repeat(128),
    });
    const response = await GET(
        new Request("https://stash.test/api/employers/employer/logo"),
        context,
    );
    expect(response.status).toBe(503);
    expect(mocks.report).toHaveBeenCalled();
});

it.each([id, `account_${id}`])(
    "rejects unprefixed or wrong-resource employer URLs: %s",
    async (invalid) => {
        expect(
            (
                await GET(
                    new Request(
                        `https://stash.test/api/employers/${invalid}/logo`,
                    ),
                    {
                        params: Promise.resolve({ id: invalid }),
                    },
                )
            ).status,
        ).toBe(400);
        expect(mocks.logo).not.toHaveBeenCalled();
    },
);
