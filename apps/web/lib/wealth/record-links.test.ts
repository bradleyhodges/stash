import { recordHref } from "@repo/shared/records/links";
import { recordHrefSchema } from "@repo/shared/records/schemas";
import { describe, expect, it } from "vitest";

describe("financial record links", () => {
    it.each([
        "https://example.test/accounts/a",
        "//example.test/accounts/a",
        "/\\example.test/accounts/a",
    ])("rejects an external response href %j", (href) => {
        expect(recordHrefSchema.safeParse(href).success).toBe(false);
    });
    it("rejects provider identities in public record links", () => {
        expect(() => recordHref("account", "bank/a?b#c%20")).toThrow();
    });

    it.each(["", " ", ".", ".."])("rejects unsafe ID %j", (id) => {
        expect(() => recordHref("account", id)).toThrow();
    });
});
