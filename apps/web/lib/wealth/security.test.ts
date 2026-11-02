import { afterEach, describe, expect, it, vi } from "vitest";

import {
    PORTAL_CSRF_HEADER,
    PORTAL_CSRF_RENDER_HEADER,
    portalCsrfRequestHeaders,
} from "../auth/csrf-token";
import {
    readWealthJson,
    validConfiguredWealthOrigin,
    validWealthCsrf,
    validWealthOrigin,
} from "./security";

const config = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: config.read,
}));
afterEach(() => vi.unstubAllEnvs());

describe("wealth request boundary", () => {
    it("uses the effective database origin rather than proxy headers or legacy environment", async () => {
        config.read.mockResolvedValue({
            instance_url: "https://saved.example.test",
        });
        vi.stubEnv("NEXTAUTH_URL", "https://legacy.example.test");
        const request = new Request("http://internal:3000/api/wealth", {
            headers: {
                origin: "https://saved.example.test",
                "x-forwarded-host": "attacker.test",
                "x-forwarded-proto": "http",
            },
        });
        await expect(validConfiguredWealthOrigin(request)).resolves.toBe(true);
        await expect(
            validConfiguredWealthOrigin(
                new Request(request.url, {
                    headers: {
                        origin: "https://attacker.test",
                        "x-forwarded-host": "attacker.test",
                    },
                }),
            ),
        ).resolves.toBe(false);
    });
    it("uses direct request origin when no public URL is configured and fails closed if config is unavailable", async () => {
        vi.stubEnv("STASH_INSTANCE_URL", "");
        config.read.mockResolvedValue({ instance_url: "" });
        const request = new Request("http://localhost:3000/api/wealth", {
            headers: { origin: "http://localhost:3000" },
        });
        await expect(validConfiguredWealthOrigin(request)).resolves.toBe(true);
        await expect(
            validConfiguredWealthOrigin(
                new Request("http://0.0.0.0:3000/api/wealth", {
                    headers: {
                        host: "localhost:3000",
                        origin: "http://localhost:3000",
                        "x-forwarded-host": "attacker.test",
                        "x-forwarded-proto": "https",
                    },
                }),
            ),
        ).resolves.toBe(true);
        expect(
            validWealthOrigin(
                new Request("http://0.0.0.0:3000/api/wealth", {
                    headers: {
                        host: "user@localhost:3000",
                        origin: "http://localhost:3000",
                    },
                }),
            ),
        ).toBe(false);
        await expect(
            validConfiguredWealthOrigin(
                new Request(request.url, {
                    headers: {
                        origin: "https://spoofed.test",
                        "x-forwarded-host": "spoofed.test",
                    },
                }),
            ),
        ).resolves.toBe(false);
        config.read.mockRejectedValue(new Error("private database failure"));
        await expect(
            validConfiguredWealthOrigin(request),
        ).rejects.toMatchObject({
            status: 503,
            message: "Instance configuration is temporarily unavailable",
        });
    });
    it("keeps submitted CSRF evidence separate from the render fallback", () => {
        const token = "a".repeat(128);
        const absent = portalCsrfRequestHeaders(new Headers(), token);
        expect(absent.get(PORTAL_CSRF_HEADER)).toBeNull();
        expect(absent.get(PORTAL_CSRF_RENDER_HEADER)).toBe(token);
        const submitted = portalCsrfRequestHeaders(
            new Headers({
                [PORTAL_CSRF_HEADER]: "b".repeat(128),
                [PORTAL_CSRF_RENDER_HEADER]: "untrusted",
            }),
            token,
        );
        expect(submitted.get(PORTAL_CSRF_HEADER)).toBe("b".repeat(128));
        expect(submitted.get(PORTAL_CSRF_RENDER_HEADER)).toBe(token);
        expect(validWealthCsrf(token, submitted.get(PORTAL_CSRF_HEADER))).toBe(
            false,
        );
    });
    it("uses the configured public origin behind a reverse proxy", () => {
        const request = new Request("https://localhost:4736/api/income", {
            headers: { origin: "https://web.stash.localhost" },
        });
        expect(validWealthOrigin(request, "https://web.stash.localhost")).toBe(
            true,
        );
        expect(validWealthOrigin(request, "https://different.test")).toBe(
            false,
        );
        expect(
            validWealthOrigin(request, "https://web.stash.localhost/path"),
        ).toBe(false);
        expect(validWealthOrigin(request, "invalid")).toBe(false);
        expect(
            validWealthOrigin(request, "https://user:pass@web.stash.localhost"),
        ).toBe(false);
        expect(
            validWealthOrigin(
                new Request(request.url),
                "https://web.stash.localhost",
            ),
        ).toBe(false);
        const spoofed = new Request(request.url, {
            headers: {
                origin: "https://attacker.test",
                "x-forwarded-host": "attacker.test",
            },
        });
        expect(validWealthOrigin(spoofed, "https://web.stash.localhost")).toBe(
            false,
        );
    });
    it("accepts only matching valid tokens", () => {
        const token = "a".repeat(128);
        expect(validWealthCsrf(token, token)).toBe(true);
        for (const other of [
            undefined,
            "",
            "b".repeat(128),
            "a".repeat(127),
            "!".repeat(128),
        ])
            expect(validWealthCsrf(token, other)).toBe(false);
        expect(validWealthCsrf(undefined, token)).toBe(false);
    });
    it("parses JSON and rejects invalid bodies and content types", async () => {
        const headers = { "Content-Type": "application/json" };
        await expect(
            readWealthJson(
                new Request("https://stash.test", {
                    method: "POST",
                    headers,
                    body: '{"action":"test"}',
                }),
            ),
        ).resolves.toEqual({ action: "test" });
        await expect(
            readWealthJson(
                new Request("https://stash.test", {
                    method: "POST",
                    headers,
                    body: "{",
                }),
            ),
        ).rejects.toThrow("valid JSON");
        await expect(
            readWealthJson(
                new Request("https://stash.test", {
                    method: "POST",
                    body: "{}",
                }),
            ),
        ).rejects.toThrow("Send JSON");
    });
    it("enforces the real stream limit independent of Content-Length", async () => {
        const request = new Request("https://stash.test", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Content-Length": "2",
            },
            body: JSON.stringify({ value: "a".repeat(17_000) }),
        });
        await expect(readWealthJson(request)).rejects.toMatchObject({
            status: 413,
        });
    });

    it("does not accept a media type that merely ends in application/json", async () => {
        await expect(
            readWealthJson(
                new Request("https://stash.test", {
                    method: "POST",
                    headers: { "Content-Type": "text/application/json" },
                    body: "{}",
                }),
            ),
        ).rejects.toMatchObject({ status: 415 });
    });

    it.each(["deadline", "disconnect", "oversize"] as const)(
        "terminates %s even when stream cleanup stalls",
        async (cause) => {
            vi.useFakeTimers();
            const abort = new AbortController();
            const cancel = vi.fn(() => new Promise<void>(() => {}));
            const stream = new ReadableStream<Uint8Array>({
                start(controller) {
                    if (cause === "oversize")
                        controller.enqueue(new Uint8Array(17_000));
                },
                cancel,
            });
            const request = new Request("https://stash.test", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: stream,
                signal: abort.signal,
                duplex: "half",
            } as RequestInit);
            try {
                const result = expect(
                    readWealthJson(request),
                ).rejects.toMatchObject({
                    status: cause === "oversize" ? 413 : 408,
                });
                if (cause === "disconnect") abort.abort();
                if (cause === "deadline")
                    await vi.advanceTimersByTimeAsync(15_000);
                await result;
                expect(cancel).toHaveBeenCalledTimes(1);
                expect(stream.locked).toBe(false);
                expect(vi.getTimerCount()).toBe(0);
            } finally {
                vi.useRealTimers();
            }
        },
    );
});
