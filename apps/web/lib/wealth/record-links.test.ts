import {
    RECORD_PATHS,
    recordHref,
    recordLink,
    recordResourceKind,
} from "@repo/database/records/links";
import { recordHrefSchema } from "@repo/database/records/schemas";
import { describe, expect, it } from "vitest";

describe("financial record links", () => {
    it.each([
        "https://example.test/accounts/a",
        "//example.test/accounts/a",
        "/\\example.test/accounts/a",
    ])("rejects an external response href %j", (href) => {
        expect(recordHrefSchema.safeParse(href).success).toBe(false);
    });
    it("uses domain-free paths for every financial record", () => {
        for (const type of Object.keys(
            RECORD_PATHS,
        ) as (keyof typeof RECORD_PATHS)[]) {
            const id = "01M4QMYT73B7FANB0FQAXJ26CM";
            const publicId = `${recordResourceKind(type)}_${id}`;
            expect(recordLink(type, id)).toEqual({
                type,
                id: publicId,
                href: `${RECORD_PATHS[type]}/${publicId}`,
            });
        }
    });

    it("rejects provider identities in public record links", () => {
        expect(() => recordHref("account", "bank/a?b#c%20")).toThrow();
    });

    it.each(["", " ", ".", ".."])("rejects unsafe ID %j", (id) => {
        expect(() => recordHref("account", id)).toThrow();
    });
});
