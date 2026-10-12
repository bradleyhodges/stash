import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    owner: vi.fn(),
    sync: vi.fn(),
    disconnect: vi.fn(),
    db: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database", () => ({ createSupabaseServiceClient: mocks.db }));
vi.mock("@repo/database/stripe/connections", () => ({
    authorizeStripeAttempt: vi.fn(),
    connectStripe: vi.fn(),
    requestStripeSync: mocks.sync,
    disconnectStripe: mocks.disconnect,
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.owner,
    reportWealthFailure: vi.fn(),
}));

import { POST } from "../../app/api/income/stripe/route";

const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const token = "a".repeat(128);
const request = (connectionId: string, action = "sync") =>
    new NextRequest("https://stash.test/api/income/stripe", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: `csrfToken=${token}`,
            "x-portal-csrf-token": token,
            Origin: "https://stash.test",
        },
        body: JSON.stringify({ action, connectionId }),
    });
beforeEach(() => {
    vi.resetAllMocks();
    mocks.owner.mockResolvedValue("auth-owner");
});

it.each([
    id,
    `account_${id}`,
    "11111111-1111-4111-8111-111111111111",
    "acct_external",
])("rejects non-public Stripe connection IDs %s", async (invalid) => {
    expect((await POST(request(invalid))).status).toBe(400);
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
});
it("decodes the connection while preserving the authenticated owner", async () => {
    expect((await POST(request(`connection_${id}`))).status).toBe(200);
    expect(mocks.sync).toHaveBeenCalledWith("auth-owner", id);
    expect((await POST(request(`connection_${id}`, "disconnect"))).status).toBe(
        200,
    );
    expect(mocks.disconnect).toHaveBeenCalledWith("auth-owner", id);
});
