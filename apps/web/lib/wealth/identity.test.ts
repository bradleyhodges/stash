import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/drizzle/client", () => ({ getDatabase: vi.fn() }));
vi.mock("@repo/database/transaction", () => ({
    transactionClient: () => async () => [{ epoch: null }],
}));
vi.mock("../../../../packages/auth/keys", () => ({
    keys: () => ({ AUTH_SECRET: "test-auth-secret" }),
}));
vi.mock("next-auth", () => ({
    default: () => () => undefined,
    getServerSession: vi.fn(),
}));
vi.mock("next-auth/middleware", () => ({ default: () => () => undefined }));
const { config } = await import("../../../../packages/auth/index");
const { authenticatedUserId } = await import(
    "../../../../packages/auth/identity"
);

describe("NextAuth session identity", () => {
    it("uses the authorised credentials ID and retains the signed subject", async () => {
        const jwt = config.callbacks.jwt;
        const initial = await jwt({
            token: { sub: "old" },
            user: { id: "verified-owner" },
            account: { type: "credentials", provider: "credentials" },
            trigger: "signIn",
        } as Parameters<typeof jwt>[0]);
        expect(initial.sub).toBe("verified-owner");
        const refreshed = await jwt({
            token: initial,
            trigger: "update",
            session: { user: { id: "attacker" } },
        } as Parameters<typeof jwt>[0]);
        expect(refreshed.sub).toBe("verified-owner");
    });
    it("exposes only the signed subject as the session ID", () => {
        const callback = config.callbacks.session;
        const session = {
            user: { name: "Owner", email: "owner@example.test" },
            expires: "2026-10-10",
        };
        const result = callback({
            session,
            token: { sub: "verified-owner" },
        } as Parameters<typeof callback>[0]);
        expect(result.user.id).toBe("verified-owner");
        const missing = callback({ session, token: {} } as Parameters<
            typeof callback
        >[0]);
        expect(missing.user.id).toBe("");
    });
    it("rejects malformed or unbounded subjects", () => {
        for (const value of [undefined, null, 1, "", "x".repeat(129)])
            expect(authenticatedUserId(value)).toBeNull();
    });
});
