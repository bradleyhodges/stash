import { describe, expect, it, vi } from "vitest";

import { merchantLogoResponse } from "../merchantLogoResponse";

const id = "01M4QMYT73B7FANB0FQAXJ26CM";
const sha512 = "a".repeat(128);
const logo = {
    content: `\\x${"ab".repeat(24)}`,
    content_type: "image/png",
    sha512,
};
const request = () =>
    new Request(`https://stash.example/api/merchants/${id}/logo`, {
        headers: { "if-none-match": `"${sha512}"` },
    });

describe("cached merchant artwork access", () => {
    it("checks authentication before reading a warmed logo or responding 304", async () => {
        const load = vi.fn(async () => logo);
        const ownsMerchant = vi.fn(async () => true);
        const response = await merchantLogoResponse(request(), id, {
            userId: async () => null,
            ownsMerchant,
            load,
        });
        expect(response.status).toBe(401);
        expect(load).not.toHaveBeenCalled();
        expect(ownsMerchant).not.toHaveBeenCalled();
    });

    it("does not expose warmed bytes after ownership is revoked", async () => {
        const load = vi.fn(async () => logo);
        let owned = true;
        const access = {
            userId: async () => "owner",
            ownsMerchant: async () => owned,
            load,
        };
        expect((await merchantLogoResponse(request(), id, access)).status).toBe(
            304,
        );
        owned = false;
        const response = await merchantLogoResponse(request(), id, access);
        expect(response.status).toBe(404);
        expect(load).toHaveBeenCalledTimes(1);
        expect(response.headers.get("cache-control")).toBe("private, no-cache");
    });

    it("returns exact image bytes with private caching and conditional revalidation", async () => {
        const access = {
            userId: async () => "owner",
            ownsMerchant: async () => true,
            load: async () => logo,
        };
        const response = await merchantLogoResponse(
            new Request(`https://stash.example/api/merchants/${id}/logo`),
            id,
            access,
        );
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-cache");
        expect(response.headers.get("vary")).toBe("Cookie");
        expect(response.headers.get("x-content-type-options")).toBe("nosniff");
        expect(response.headers.get("content-type")).toBe("image/png");
        expect(response.headers.get("etag")).toBe(`"${sha512}"`);
        expect(Buffer.from(await response.arrayBuffer())).toEqual(
            Buffer.from(logo.content.slice(2), "hex"),
        );
        const cached = await merchantLogoResponse(request(), id, access);
        expect(cached.status).toBe(304);
        expect(await cached.text()).toBe("");
    });

    it("rejects invalid identifiers before database access and rejects corrupt stored artwork", async () => {
        const load = vi.fn(async () => ({ ...logo, content: "bad" }));
        const ownsMerchant = vi.fn(async () => true);
        const access = { userId: async () => "owner", ownsMerchant, load };
        const invalid = await merchantLogoResponse(request(), "bad", access);
        expect(invalid.status).toBe(404);
        expect(ownsMerchant).not.toHaveBeenCalled();
        expect(load).not.toHaveBeenCalled();

        await expect(
            merchantLogoResponse(request(), id, access),
        ).rejects.toThrow("invalid_logo_encoding");
    });
});
