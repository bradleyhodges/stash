import type { Session } from "@repo/auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    select: vi.fn(),
    eq: vi.fn(),
    single: vi.fn(),
    role: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/notifications/store", () => ({ roleFor: mocks.role }));
vi.mock("@repo/database", () => ({
    createSupabaseServiceClient: async () => ({
        from: () => ({
            select: mocks.select.mockImplementation(() => ({
                eq: mocks.eq.mockImplementation(() => ({
                    abortSignal: () => ({ single: mocks.single }),
                })),
            })),
        }),
    }),
}));

import { getUserFromSession } from "@/app/utils/getUserFromSession";

const session: Session = {
    user: {
        id: "subject ",
        username: "person",
        name: "Person",
        email: "stale@example.test",
        image: null,
        currency: "AUD",
        year_of_birth: null,
        emailVerified: null,
        redbark_api_key: null,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
    },
    expires: "2030-01-01",
};

describe("client profile boundary", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.role.mockResolvedValue("user");
        mocks.single.mockResolvedValue({
            data: {
                id: "subject ",
                username: "person",
                name: "Person",
                email: "person@example.test",
                image: null,
                currency: "AUD",
                year_of_birth: null,
                password: "private-password-hash",
                redbark_api_key: "private-key",
            },
            error: null,
        });
    });
    it("uses the exact verified subject and excludes credential fields", async () => {
        const profile = await getUserFromSession(session);
        expect(mocks.eq).toHaveBeenCalledWith("id", "subject ");
        expect(mocks.select).not.toHaveBeenCalledWith("*");
        expect(mocks.role).toHaveBeenCalledWith("subject ");
        expect(profile).toMatchObject({ id: "subject ", role: "user" });
        expect(profile).not.toHaveProperty("password");
        expect(profile).not.toHaveProperty("redbark_api_key");
    });
    it("does not use email as an identity fallback and sanitizes database errors", async () => {
        expect(
            await getUserFromSession({
                user: { ...session.user, id: "" },
                expires: "2030-01-01",
            }),
        ).toBeNull();
        expect(mocks.eq).not.toHaveBeenCalled();
        mocks.single.mockResolvedValue({
            data: null,
            error: { code: "failed", message: "private database context" },
        });
        await expect(getUserFromSession(session)).rejects.toThrow(
            "User profile is temporarily unavailable",
        );
    });
});
