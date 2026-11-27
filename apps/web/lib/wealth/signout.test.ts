import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import {
    GET,
    HEAD,
    POST,
} from "../../app/(routes)/(authenticated)/signout/route";

vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "https://stash.test" }),
}));

const token = "a".repeat(128);

/** Submit through the internal bind address as the browser would through a public reverse proxy. */
const submit = (
    cookies: string[] = [],
    body = new URLSearchParams({ csrfToken: token }).toString(),
    headers: Record<string, string> = {},
) =>
    POST(
        new NextRequest("http://internal:3000/signout", {
            method: "POST",
            body,
            headers: {
                "Content-Type": "application/x-www-form-urlencoded",
                Cookie: [`csrfToken=${token}`, ...cookies].join("; "),
                Origin: "https://stash.test",
                ...headers,
            },
        }),
    );

describe("sign-out", () => {
    it.each(["next-auth.session-token", "__Secure-next-auth.session-token"])(
        "expires all numbered chunks of %s",
        async (name) => {
            const chunkNames = [0, 1, 10].map((index) => `${name}.${index}`);
            const response = await submit(
                chunkNames.map((chunk) => `${chunk}=token`),
            );

            for (const chunk of chunkNames) {
                expect(response.cookies.get(chunk)).toMatchObject({
                    value: "",
                    path: "/",
                    expires: new Date(0),
                    secure: name.startsWith("__Secure-"),
                });
            }
        },
    );

    it("keeps existing base-cookie cleanup and the signed-out redirect", async () => {
        const response = await submit();
        expect(response.status).toBe(303);
        expect(response.headers.get("location")).toBe("/auth?signed_out=true");
        for (const name of [
            "next-auth.session-token",
            "__Secure-next-auth.session-token",
            "next-auth.callback-url",
            "__Secure-next-auth.callback-url",
            "next-auth.csrf-token",
            "__Host-next-auth.csrf-token",
        ]) {
            expect(response.cookies.get(name)?.expires).toEqual(new Date(0));
            if (name.startsWith("__Secure-") || name.startsWith("__Host-")) {
                expect(response.cookies.get(name)?.secure).toBe(true);
            }
        }
    });

    it("preserves unrelated cookies and similar non-chunk names", async () => {
        const unrelated = [
            "theme",
            "portal-csrf",
            "next-auth.session-token-backup",
            "next-auth.session-token.",
            "next-auth.session-token.other",
            "next-auth.session-token.0.backup",
            "__Secure-next-auth.session-token.1x",
            "next-auth.callback-url.0",
        ];
        const response = await submit(unrelated.map((name) => `${name}=keep`));
        for (const name of unrelated)
            expect(response.cookies.has(name)).toBe(false);
    });

    it.each([GET, HEAD])(
        "keeps session cookies intact until sign-out is explicitly submitted",
        (read) => {
            const response = read();
            expect(response.status).toBe(303);
            expect(response.headers.get("location")).toBe(
                "/api/auth/signout?callbackUrl=%2Fauth%3Fsigned_out%3Dtrue",
            );
            expect(response.headers.has("set-cookie")).toBe(false);
        },
    );

    it.each<[string, Record<string, string>, number]>([
        ["", {}, 403],
        ["csrfToken=stale", {}, 403],
        [`csrfToken=${token}&csrfToken=${token}`, {}, 403],
        [`csrfToken=${token}`, { Cookie: "theme=dark" }, 403],
        [`csrfToken=${token}`, { Origin: "https://other.test" }, 403],
        [`csrfToken=${token}`, { "Content-Type": "application/json" }, 415],
        ["x".repeat(1025), {}, 413],
    ])(
        "rejects invalid sign-out requests without changing cookies",
        async (body, headers, status) => {
            const response = await submit([], body, headers);
            expect(response.status).toBe(status);
            expect(response.headers.has("set-cookie")).toBe(false);
            expect(response.headers.has("location")).toBe(false);
        },
    );
});
