import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@repo/database", () => ({
    createSupabaseServiceClient: mocks.client,
}));

import { employerLogo } from "./employer-logo";

function fixture(linked: boolean, employerOwner: string | null = "owner") {
    const calls: unknown[][] = [];
    const data: Record<string, unknown> = {
        employment: linked ? [{ id: "job" }] : [],
        employer: { user: employerOwner, domain: "example.com", au_abn: null },
        merchant: [
            {
                id: "merchant",
                merchant_logo: {
                    content: "bytes",
                    content_type: "image/png",
                    sha256: "hash",
                },
            },
        ],
    };
    mocks.client.mockResolvedValue({
        from(table: string) {
            calls.push(["from", table]);
            const result = { data: data[table], error: null };
            const q = {
                select: () => q,
                eq: (key: string, value: unknown) => {
                    calls.push([table, key, value]);
                    return q;
                },
                gt: (key: string, value: unknown) => {
                    calls.push([table, key, value]);
                    return q;
                },
                limit: () => q,
                order: () => q,
                maybeSingle: () => Promise.resolve(result),
                abortSignal: () => q,
                // biome-ignore lint/suspicious/noThenProperty: Supabase queries are intentionally PromiseLike.
                then: (resolve: (v: unknown) => void) =>
                    Promise.resolve(result).then(resolve),
            };
            return q;
        },
    });
    return calls;
}
beforeEach(() => vi.clearAllMocks());
it("requires owned employment and never loads artwork for another user's employer", async () => {
    const calls = fixture(false);
    expect(await employerLogo("owner", "employer")).toBeNull();
    expect(calls).toContainEqual(["employment", "user", "owner"]);
    expect(calls.filter((c) => c[0] === "from")).toEqual([
        ["from", "employment"],
    ]);
    fixture(true, "someone-else");
    expect(await employerLogo("owner", "employer")).toBeNull();
});
it("serves only existing, unexpired artwork matched to a linked employer domain", async () => {
    const calls = fixture(true, null);
    expect(await employerLogo("owner", "employer")).toMatchObject({
        merchantId: "merchant",
        content_type: "image/png",
    });
    expect(calls).toContainEqual([
        "merchant",
        "identity->>domain",
        "example.com",
    ]);
    expect(calls.some((c) => c[1] === "merchant_logo.expires_at")).toBe(true);
});
