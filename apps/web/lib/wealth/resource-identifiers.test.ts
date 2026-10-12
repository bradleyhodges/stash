import {
    createPublicId,
    fromPublicId,
    privateSourceKey,
    publicSourceKey,
    RESOURCE_KINDS,
    toPublicId,
} from "@repo/database/records/identifiers";
import { describe, expect, it } from "vitest";

const id = "01M4QMYT73B7FANB0FQAXJ26CM";

describe("resource identity contract", () => {
    it.each(RESOURCE_KINDS)(
        "roundtrips %s without accepting bare IDs",
        (kind) => {
            const encoded = toPublicId(kind, id);
            expect(fromPublicId(kind, encoded)).toBe(id);
            expect(toPublicId(kind, encoded)).toBe(encoded);
            expect(() => fromPublicId(kind, id)).toThrow();
            expect(() => fromPublicId(kind, `wrong_${id}`)).toThrow();
        },
    );
    it.each([
        "",
        "account_",
        `account_${id.toLowerCase()}`,
        `account_${id}/`,
        "account_81M4QMYT73B7FANB0FQAXJ26CM",
        `account_account_${id}`,
    ])("rejects malformed IDs %s", (value) => {
        expect(() => fromPublicId("account", value)).toThrow();
    });
    it("creates distinct stable draft identities with valid ULIDs", () => {
        const values = Array.from({ length: 100 }, () =>
            createPublicId("budget"),
        );
        expect(new Set(values).size).toBe(100);
        for (const value of values)
            expect(fromPublicId("budget", value)).toHaveLength(26);
    });
    it("encodes source keys without accepting mismatched source types", () => {
        expect(publicSourceKey(`budget:${id}`)).toBe(`budget:budget_${id}`);
        expect(privateSourceKey(`budget:budget_${id}`)).toBe(`budget:${id}`);
        expect(() => privateSourceKey(`budget:account_${id}`)).toThrow();
        expect(() => privateSourceKey(`budget:${id}`)).toThrow();
    });
});
