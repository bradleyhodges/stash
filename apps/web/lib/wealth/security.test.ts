import { describe, expect, it } from "vitest";
import { readWealthJson, validWealthCsrf } from "./security";

describe("wealth request boundary", () => {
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
});
