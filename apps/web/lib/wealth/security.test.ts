import { describe, expect, it, vi } from "vitest";
import {
    PORTAL_CSRF_HEADER,
    PORTAL_CSRF_RENDER_HEADER,
    portalCsrfRequestHeaders,
} from "../auth/csrf-token";
import { readWealthJson, validWealthCsrf, validWealthOrigin } from "./security";

describe("wealth request boundary", () => {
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
