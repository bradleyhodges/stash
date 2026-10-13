import assert from "node:assert/strict";
import { test } from "node:test";
import { payeeNameSchema } from "../payees/schemas";

for (const [name, whitespace] of [
    ["em space", "\u2003"],
    ["non-breaking space", "\u00a0"],
]) {
    test(`normalizes pasted ${name} before storing a payee`, () => {
        assert.equal(
            payeeNameSchema.parse(
                `${whitespace}Acme${whitespace}${whitespace}Water${whitespace}`,
            ),
            "Acme Water",
        );
        assert.equal(
            payeeNameSchema.safeParse(whitespace.repeat(3)).success,
            false,
        );
    });
}

test("checks payee length after Unicode whitespace normalization", () => {
    assert.equal(
        payeeNameSchema.parse(` ${"A".repeat(160)}\u2003 `).length,
        160,
    );
    assert.equal(payeeNameSchema.safeParse("A".repeat(161)).success, false);
});
