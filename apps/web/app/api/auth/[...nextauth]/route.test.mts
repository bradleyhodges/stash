import { describe, expect, it, vi } from "vitest";

vi.mock("@repo/auth", () => ({
    handlers: {
        GET: vi.fn(() => new Response("handled by next-auth", { status: 200 })),
        POST: vi.fn(() => new Response(null, { status: 200 })),
    },
}));

const { handlers } = await import("@repo/auth");
const { GET } = await import("./route");

describe("auth route", () => {
    it("delegates the development credentials callback to NextAuth", async () => {
        const request = new Request(
            "https://web.stash.localhost/api/auth/callback/dev",
        );
        const context = {
            params: Promise.resolve({ nextauth: ["callback", "dev"] }),
        };

        const response = await GET(
            request as Parameters<typeof GET>[0],
            context,
        );

        expect(handlers.GET).toHaveBeenCalledOnce();
        expect(response.status).toBe(200);
    });
});
