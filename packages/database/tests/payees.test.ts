import assert from "node:assert/strict";
import { test } from "node:test";

import {
    payeeCommandSchema,
    payeeNameSchema,
} from "@repo/shared/payees/schemas";
import { toPublicId } from "@repo/shared/records/identifiers";
import { privatePayeeCommand, publicPayeeCommandSchema } from "../payees/wire";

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

test("merge commands validate and decode both owner-scoped references", () => {
    const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
    const targetId = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
    const command = {
        action: "merge" as const,
        id,
        targetId,
        expectedItemCount: 2,
    };
    const publicCommand = {
        ...command,
        id: toPublicId("payee", id),
        targetId: toPublicId("payee", targetId),
    };
    assert.deepEqual(
        privatePayeeCommand(publicPayeeCommandSchema.parse(publicCommand)),
        command,
    );
    assert.equal(
        payeeCommandSchema.safeParse({ ...command, expectedItemCount: -1 })
            .success,
        false,
    );
    assert.equal(
        publicPayeeCommandSchema.safeParse({
            ...publicCommand,
            targetId: toPublicId("budget", targetId),
        }).success,
        false,
    );
});
