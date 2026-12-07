import {
    decryptStripeKey,
    encryptStripeKey,
} from "@repo/database/stripe/credentials";
import {
    credentialRecipient,
    sealCredentials,
} from "@repo/shared/recovery-key-transport.ts";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    owner: vi.fn(),
    sync: vi.fn(),
    disconnect: vi.fn(),
    db: vi.fn(),
    findKey: vi.fn(),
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
vi.mock("@repo/database/drizzle/query", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@repo/database/drizzle/query")>()),
    queryOne: mocks.findKey,
}));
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
const key = `rk_test_${"0".repeat(24)}`;

/** Represent an authenticated browser with its own CSRF cookie. */
const commandRequest = (
    command: object,
    csrf = token,
    origin = "https://stash.test",
    submitted = csrf,
) =>
    new NextRequest(`${origin}/api/income/stripe`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: `csrfToken=${csrf}`,
            "x-portal-csrf-token": submitted,
            Origin: origin,
        },
        body: JSON.stringify(command),
    });
const request = (connectionId: string, action = "sync") =>
    commandRequest({ action, connectionId });
beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("STASH_ENCRYPTION_KEY", "1".repeat(64));
    mocks.owner.mockResolvedValue("auth-owner");
    mocks.config.mockResolvedValue({
        instance_url: "",
        is_stripe_api_enabled: true,
    });
});
afterEach(() => vi.unstubAllEnvs());

it.each(["connect", "sync"])(
    "disabled Stripe rejects %s before reserving attempts or calling providers",
    async (action) => {
        mocks.config.mockResolvedValue({
            instance_url: "",
            is_stripe_api_enabled: false,
        });
        const response = await POST(
            action === "connect"
                ? commandRequest({ action })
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

it("rejects a restricted key sent outside the credential exchange", async () => {
    const response = await POST(
        commandRequest({
            action: "connect",
            key,
        }),
    );
    expect(response.status).toBe(400);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
});

it("verifies a sealed key only once, in the browser and account that requested it", async () => {
    const foreign = "b".repeat(128);
    const preflight = await POST(commandRequest({ action: "prepare-connect" }));
    expect(preflight.status).toBe(200);
    expect(preflight.headers.get("cache-control")).toBe("private, no-store");
    const recipient = credentialRecipient.parse(await preflight.json());
    const sealedKey = await sealCredentials("stripe-connect", recipient, {
        key,
    });
    const command = { action: "connect", sealedKey };
    expect(JSON.stringify(command)).not.toContain(key);

    expect((await POST(commandRequest(command, foreign))).status).toBe(409);
    mocks.owner.mockResolvedValueOnce("other-user");
    expect((await POST(commandRequest(command))).status).toBe(409);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();

    mocks.fetch
        .mockResolvedValueOnce(Response.json({ id: "acct_Fixture123" }))
        .mockResolvedValueOnce(Response.json({ data: [], has_more: false }));
    expect((await POST(commandRequest(command))).status).toBe(200);
    expect(mocks.authorize).toHaveBeenCalledExactlyOnceWith("auth-owner");
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenNthCalledWith(
        1,
        "https://api.stripe.com/v1/account?",
        expect.objectContaining({
            headers: expect.objectContaining({
                Authorization: `Bearer ${key}`,
            }),
        }),
    );
    const connected = mocks.connect.mock.lastCall?.[1];
    expect(connected).toMatchObject({
        accountId: "acct_Fixture123",
        livemode: false,
    });
    expect(connected?.encryptedKey).not.toContain(key);
    expect(decryptStripeKey(connected.encryptedKey, "auth-owner")).toBe(key);
    expect((await POST(commandRequest(command))).status).toBe(409);
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
});

it("requires CSRF validation and a secure origin to issue a Stripe recipient", async () => {
    const prepare = { action: "prepare-connect" };
    expect(
        (
            await POST(
                commandRequest(
                    prepare,
                    token,
                    "https://stash.test",
                    "b".repeat(128),
                ),
            )
        ).status,
    ).toBe(403);
    expect(
        (await POST(commandRequest(prepare, token, "http://stash.test")))
            .status,
    ).toBe(403);
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
});

it("can verify an existing encrypted Stripe key without a new key exchange", async () => {
    mocks.findKey.mockResolvedValueOnce({
        stripe_api_key: encryptStripeKey(key, "auth-owner"),
    });
    mocks.fetch
        .mockResolvedValueOnce(Response.json({ id: "acct_Fixture123" }))
        .mockResolvedValueOnce(Response.json({ data: [], has_more: false }));

    const response = await POST(
        commandRequest({ action: "connect" }, token, "http://stash.test"),
    );
    expect(response.status).toBe(200);
    expect(mocks.findKey).toHaveBeenCalledOnce();
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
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
