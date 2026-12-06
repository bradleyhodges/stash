import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";

process.env.STASH_ENCRYPTION_KEY = "09".repeat(32);

test("new notification secrets use shared encryption with authenticated provider and owner binding", async () => {
    const { decrypt, encrypt } = await import("@repo/crypto");
    const { seal, unseal } = await import("../secrets");
    const sealed = seal("private-token", "discord:alice");
    assert.equal(sealed.slice(0, 3), "v2.");
    assert.equal(sealed.includes("private-token"), false);
    assert.deepEqual(JSON.parse(decrypt(sealed)), {
        purpose: "stash:notifications:discord:alice",
        value: "private-token",
    });
    assert.equal(unseal(sealed, "discord:alice"), "private-token");
    assert.throws(
        () => unseal(sealed, "discord:bob"),
        /notification_credential_invalid/,
    );
    assert.throws(
        () => unseal(sealed, "push:alice"),
        /notification_credential_invalid/,
    );
    assert.throws(
        () => unseal(`${sealed.slice(0, -5)}AAAAA`, "discord:alice"),
        /notification_credential_invalid/,
    );
    assert.throws(
        () => unseal("private-token", "discord:alice"),
        /notification_credential_invalid/,
    );
    assert.throws(
        () => unseal(encrypt("private-token"), "discord:alice"),
        /notification_credential_invalid/,
    );
});

test("legacy ciphertext is rejected even when the old migration key remains set", async () => {
    const { unseal } = await import("../secrets");
    const prior = process.env.STASH_INTEGRATION_ENCRYPTION_KEY;
    const legacyKey = Buffer.alloc(32, 5);
    const iv = Buffer.alloc(12, 1);
    const cipher = createCipheriv("aes-256-gcm", legacyKey, iv);
    cipher.setAAD(Buffer.from("stash:notifications:push:alice"));
    const body = Buffer.concat([
        cipher.update("legacy-subscription", "utf8"),
        cipher.final(),
    ]);
    const envelope = `v1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`;
    try {
        process.env.STASH_INTEGRATION_ENCRYPTION_KEY =
            legacyKey.toString("base64");
        assert.throws(
            () => unseal(envelope, "push:alice"),
            /notification_credential_invalid/,
        );
    } finally {
        if (prior === undefined)
            delete process.env.STASH_INTEGRATION_ENCRYPTION_KEY;
        else process.env.STASH_INTEGRATION_ENCRYPTION_KEY = prior;
    }
});
