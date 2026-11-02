import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET } from "../../app/(routes)/(authenticated)/signout/route";

describe("sign-out", () => {
    it.each(["next-auth.session-token", "__Secure-next-auth.session-token"])(
        "expires all numbered chunks of %s",
        async (name) => {
            const chunkNames = [0, 1, 10].map((index) => `${name}.${index}`);
            const request = new NextRequest("https://stash.test/signout", {
                headers: {
                    cookie: chunkNames
                        .map((chunk) => `${chunk}=token`)
                        .join("; "),
                },
            });

            const response = await GET(request);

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
        const response = await GET(
            new NextRequest("https://stash.test/signout"),
        );
        expect(response.status).toBe(307);
        expect(response.headers.get("location")).toBe(
            "https://stash.test/auth?signed_out=true",
        );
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
        const response = await GET(
            new NextRequest("https://stash.test/signout", {
                headers: {
                    cookie: unrelated.map((name) => `${name}=keep`).join("; "),
                },
            }),
        );
        for (const name of unrelated)
            expect(response.cookies.has(name)).toBe(false);
    });
});
