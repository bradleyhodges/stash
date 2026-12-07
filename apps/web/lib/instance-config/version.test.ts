import { beforeEach, describe, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@repo/network", () => ({ configuredFetch: request }));

beforeEach(() => {
    vi.resetModules();
    request.mockReset();
});

describe("instance version checks", () => {
    it("does not contact GitHub when disabled", async () => {
        const { checkInstanceVersion } = await import("./version");
        expect(await checkInstanceVersion(false)).toMatchObject({
            status: "disabled",
        });
        expect(request).not.toHaveBeenCalled();
    });

    it("deduplicates release lookups and caches a valid stable release", async () => {
        request.mockResolvedValue(
            new Response(JSON.stringify({ tag_name: "v999.0.0" })),
        );
        const { checkInstanceVersion } = await import("./version");
        const [first, second] = await Promise.all([
            checkInstanceVersion(true),
            checkInstanceVersion(true),
        ]);
        expect(first).toEqual(second);
        expect(first).toMatchObject({
            status: "update_available",
            latestVersion: "999.0.0",
            releaseUrl:
                "https://github.com/bradleyhodges/stash/releases/tag/v999.0.0",
        });
        await checkInstanceVersion(true);
        expect(request).toHaveBeenCalledTimes(1);
        expect(await checkInstanceVersion(false)).toMatchObject({
            status: "disabled",
        });
    });

    it.each([
        new Response("unavailable", { status: 503 }),
        new Response(JSON.stringify({ tag_name: "<script>" })),
        new Response("x".repeat(128_001)),
    ])(
        "handles failed, malformed and oversized responses without leaking errors",
        async (response) => {
            request.mockResolvedValue(response);
            const { checkInstanceVersion } = await import("./version");
            expect(await checkInstanceVersion(true)).toMatchObject({
                status: "unavailable",
            });
            await checkInstanceVersion(true);
            expect(request).toHaveBeenCalledTimes(1);
        },
    );

    it("compares versions numerically and never recommends a downgrade", async () => {
        const { newerRelease } = await import("./version");
        expect(newerRelease("4.2.9", "v4.2.10")).toBe(true);
        expect(newerRelease("4.2.9", "4.3.0")).toBe(true);
        expect(newerRelease("4.2.9", "4.2.9")).toBe(false);
        expect(newerRelease("4.2.9", "4.1.99")).toBe(false);
        expect(newerRelease("4.2.9", "4.3.0-beta")).toBe(false);
    });

    it("releases the reader when the release response stream fails", async () => {
        const body = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.error(new Error("Release connection interrupted"));
            },
        });
        request.mockResolvedValue(new Response(body));

        const { checkInstanceVersion } = await import("./version");

        expect(await checkInstanceVersion(true)).toMatchObject({
            status: "unavailable",
        });
        expect(body.locked).toBe(false);
    });
});
