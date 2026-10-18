import { describe, expect, it, vi } from "vitest";
import { merchantLogoResponse } from "../merchant-logo-response";

const id = "01M4QMYT73B7FANB0FQAXJ26CM";
const sha256 = "a".repeat(64);
const logo = {
    content: `\\x${"ab".repeat(24)}`,
    content_type: "image/png",
    sha256,
};
const request = () =>
    new Request(`https://stash.example/api/merchants/${id}/logo`, {
        headers: { "if-none-match": `"${sha256}"` },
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
});
