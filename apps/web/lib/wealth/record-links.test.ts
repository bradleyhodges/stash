import {
    RECORD_PATHS,
    recordHref,
    recordLink,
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
            expect(recordLink(type, "record-123")).toEqual({
                type,
                id: "record-123",
                href: `${RECORD_PATHS[type]}/record-123`,
            });
        }
    });

    it("encodes provider IDs as a single path segment", () => {
        expect(recordHref("account", "bank/a?b#c%20")).toBe(
            "/accounts/bank%2Fa%3Fb%23c%2520",
        );
    });

    it.each(["", " ", ".", ".."])("rejects unsafe ID %j", (id) => {
        expect(() => recordHref("account", id)).toThrow();
    });
});
