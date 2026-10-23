import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    owner: vi.fn(),
    sync: vi.fn(),
    disconnect: vi.fn(),
    db: vi.fn(),
    config: vi.fn(),
    authorize: vi.fn(),
    connect: vi.fn(),
    fetch: vi.fn(),
}));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: mocks.config,
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/network", () => ({ configuredFetch: mocks.fetch }));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: mocks.db }));
vi.mock("@repo/database/stripe/connections", () => ({
    authorizeStripeAttempt: mocks.authorize,
    connectStripe: mocks.connect,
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
const commandRequest = (command: Record<string, string>) =>
    new NextRequest("https://stash.test/api/income/stripe", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: `csrfToken=${token}`,
            "x-portal-csrf-token": token,
            Origin: "https://stash.test",
        },
        body: JSON.stringify(command),
    });
const request = (connectionId: string, action = "sync") =>
    commandRequest({ action, connectionId });
beforeEach(() => {
    vi.resetAllMocks();
    mocks.owner.mockResolvedValue("auth-owner");
    mocks.config.mockResolvedValue({
        instance_url: "",
        is_stripe_api_enabled: true,
    });
});
it.each(["connect", "sync"])(
    "disabled Stripe rejects %s before reserving attempts or calling providers",
    async (action) => {
        mocks.config.mockResolvedValue({
            instance_url: "",
            is_stripe_api_enabled: false,
        });
        const response = await POST(
            action === "connect"
                ? commandRequest({
                      action,
                      key: "rk_test_abcdefghijklmnop0123456789",
                  })
                : request(`connection_${id}`),
        );
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
            error: "Stripe is disabled by the administrator",
        });
        expect(mocks.db).not.toHaveBeenCalled();
        expect(mocks.authorize).not.toHaveBeenCalled();
        expect(mocks.connect).not.toHaveBeenCalled();
        expect(mocks.sync).not.toHaveBeenCalled();
        expect(mocks.fetch).not.toHaveBeenCalled();
    },
);
it("allows disconnecting an existing connection while Stripe is disabled", async () => {
    mocks.config.mockResolvedValue({
        instance_url: "",
        is_stripe_api_enabled: false,
    });
    expect((await POST(request(`connection_${id}`, "disconnect"))).status).toBe(
        200,
    );
    expect(mocks.disconnect).toHaveBeenCalledWith("auth-owner", id);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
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
