import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createCipheriv } from "node:crypto";
import { test } from "node:test";
import { promisify } from "node:util";

import {
    createEncryption,
    DecryptionError,
    MAX_PLAINTEXT_BYTES,
} from "@repo/crypto/encryption";

const run = promisify(execFile);
const originalKey = "ab".repeat(32);
const replacementKey = "cd".repeat(32);

/** Produce the deployed format independently of the extracted implementation. */
const existingEnvelope = (plaintext: string): string => {
    const nonce = Buffer.alloc(12, 7);
    const cipher = createCipheriv(
        "aes-256-gcm",
        Buffer.from(originalKey, "hex"),
        nonce,
        { authTagLength: 16 },
    );
    cipher.setAAD(Buffer.from("@repo/crypto:v1:aes-256-gcm", "utf8"), {
        plaintextLength: Buffer.byteLength(plaintext, "utf8"),
    });
    const encrypted = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
    ]);

    return `v1.${nonce.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
};

test("explicit codecs retain existing v1 compatibility and keep keys independent", () => {
    const original = createEncryption(originalKey.toUpperCase());
    const replacement = createEncryption(replacementKey);
    const plaintext = "  Credentials \u0000 with Unicode: 🔑 café\n";
    assert.equal(original.decrypt(existingEnvelope(plaintext)), plaintext);
    assert.equal(original.decrypt(existingEnvelope("")), "");
    const first = original.encrypt(plaintext);
    assert.match(first, /^v2\./);
    assert.notEqual(first, original.encrypt(plaintext));
    assert.equal(original.decrypt(first), plaintext);
    assert.throws(() => replacement.decrypt(first), DecryptionError);
    assert.throws(
        () => original.decrypt(replacement.encrypt(plaintext)),
        DecryptionError,
    );
    assert.equal(Object.isFrozen(original), true);
});

test("UTF-8 limits retain exact maximum-sized and empty plaintext", () => {
    const encryption = createEncryption(originalKey);
    const maximum = "🔑".repeat(MAX_PLAINTEXT_BYTES / 4);
    assert.equal(encryption.decrypt(encryption.encrypt(maximum)), maximum);
    assert.equal(encryption.decrypt(encryption.encrypt("")), "");
    assert.throws(() => encryption.encrypt(`${maximum}a`), RangeError);
});

test("invalid explicit keys fail without including key material", () => {
    for (const key of [
        "",
        "a".repeat(63),
        "a".repeat(65),
        `${"a".repeat(63)}g`,
        ` ${originalKey}`,
        `${originalKey}\n`,
    ]) {
        assert.throws(() => createEncryption(key), {
            name: "TypeError",
            message: "Encryption key must be 64 hexadecimal characters.",
        });
    }
});

test("wrong key, nonce, tag, ciphertext, malformed and oversized envelopes share a safe error", () => {
    const encryption = createEncryption(originalKey);
    const envelope = encryption.encrypt("sensitive stored credential");
    const parts = envelope.split(".");
    const malformed = [
        "plaintext credential",
        "v1:legacy-envelope",
        envelope.replace("v2.", "v1."),
        `${envelope}.extra`,
        `${envelope}=`,
        "v1....",
        `v1.${"a".repeat(MAX_PLAINTEXT_BYTES * 2)}`,
        createEncryption(replacementKey).encrypt("private"),
    ];
    for (const index of [1, 2, 3]) {
        const changed = [...parts];
        const part = changed[index];
        assert.ok(part);
        const bytes = Buffer.from(part, "base64url");
        const first = bytes[0];
        assert.notEqual(first, undefined);
        bytes[0] = (first ?? 0) ^ 1;
        changed[index] = bytes.toString("base64url");
        malformed.push(changed.join("."));
    }
    // The final tag character has unused bits that must not accept aliases.
    const nonCanonical = [...parts];
    const tag = nonCanonical[2];
    assert.ok(tag);
    const alphabet =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const finalIndex = alphabet.indexOf(tag.slice(-1));
    nonCanonical[2] = `${tag.slice(0, -1)}${alphabet[finalIndex + 1]}`;
    malformed.push(nonCanonical.join("."));

    for (const candidate of malformed) {
        assert.throws(
            () => encryption.decrypt(candidate),
            (error: unknown) => {
                assert.ok(error instanceof DecryptionError);
                assert.equal(
                    error.message,
                    "Ciphertext is invalid or failed authentication.",
                );
                assert.equal(error.cause, undefined);
                return true;
            },
        );
    }
});

test("explicit imports work without env keys and leave the root deployment codec unchanged", async () => {
    const env = { ...process.env };
    delete env.STASH_ENCRYPTION_KEY;
    delete env.STASH_INTEGRATION_ENCRYPTION_KEY;
    delete env.DATABASE_URL;
    const { stdout, stderr } = await run(
        process.execPath,
        [
            "--import",
            "tsx",
            "--conditions=react-server",
            "--input-type=module",
            "--eval",
            `
                import assert from "node:assert/strict";
                const { createEncryption, DecryptionError } = await import("@repo/crypto/encryption");
                const { createCredentialRekeyer } = await import("@repo/database/recovery/credentials");
                const before = { ...process.env };
                const source = createEncryption("ab".repeat(32));
                const destination = createEncryption("cd".repeat(32));
                const rekey = createCredentialRekeyer(source, destination);
                const payload = '{ "value": "private", "purpose": "stash:stripe:alice" }';
                assert.equal(destination.decrypt(rekey(source.encrypt(payload), { kind: "stripe", user: "alice" })), payload);
                assert.deepEqual({ ...process.env }, before);

                process.env.STASH_ENCRYPTION_KEY = "ef".repeat(32);
                const root = await import("@repo/crypto");
                const rootKey = createEncryption("ef".repeat(32));
                assert.equal(root.DecryptionError, DecryptionError);
                assert.equal(rootKey.decrypt(root.encrypt("root")), "root");
                process.env.STASH_ENCRYPTION_KEY = "01".repeat(32);
                assert.equal(root.decrypt(rootKey.encrypt("still original")), "still original");
                assert.throws(() => root.decrypt(destination.encrypt("separate")), DecryptionError);
                assert.equal(source.decrypt(source.encrypt("source")), "source");
                assert.equal(process.env.STASH_ENCRYPTION_KEY, "01".repeat(32));
                console.log("explicit-and-root-compatible");
            `,
        ],
        { env, timeout: 15_000, windowsHide: true },
    );
    assert.equal(stdout.trim(), "explicit-and-root-compatible");
    assert.equal(stderr, "");
});

test("the root package still validates its deployment key eagerly", async () => {
    const env = { ...process.env };
    delete env.STASH_ENCRYPTION_KEY;
    const { stdout } = await run(
        process.execPath,
        [
            "--import",
            "tsx",
            "--conditions=react-server",
            "--input-type=module",
            "--eval",
            `
            import assert from "node:assert/strict";
            await assert.rejects(import("@repo/crypto"));
            console.log("missing-key-rejected");
        `,
        ],
        { env, timeout: 15_000, windowsHide: true },
    );
    assert.equal(stdout.trim(), "missing-key-rejected");
});
