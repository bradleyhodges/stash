import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { promisify } from "node:util";

import { createEncryption, DecryptionError } from "@repo/crypto/encryption";
import { secretConfigKeys } from "@repo/database/instance-config/schema";
import {
    type CredentialLocation,
    CredentialRekeyError,
    createCredentialRekeyer,
} from "@repo/database/recovery/credentials";

const source = createEncryption("ab".repeat(32));
const destination = createEncryption("cd".repeat(32));
const rekey = createCredentialRekeyer(source, destination);
const configurationColumns = [
    "stash_api_key",
    "redbark_api_key",
    "coinmarketcap_api_key",
    "brandfetch_api_key",
    "goldapi_api_key",
    "openai_api_key",
    "stash_pro_product_key",
    "notify_email_resend_api_key",
    "notify_sms_twilio_auth_token",
    "notify_webpush_vapid_private_key",
] as const;
const userFixtures = [
    { kind: "stripe", purpose: "stash:stripe:existing-owner" },
    { kind: "discord", purpose: "stash:notifications:discord:existing-owner" },
    { kind: "push", purpose: "stash:notifications:push:existing-owner" },
] as const;

/** Confirm safe, uniform failure without preserving a source error or payload. */
const rekeyFailure = (action: () => unknown): void => {
    assert.throws(action, (error: unknown) => {
        assert.ok(error instanceof CredentialRekeyError);
        assert.equal(error.code, "credential_rekey_failed");
        assert.equal(error.message, "Stored credential could not be rekeyed.");
        assert.equal(error.cause, undefined);
        return true;
    });
};

/** Check exact authenticated JSON preservation, fresh encryption, and round trip. */
const roundTrip = (purpose: string, location: CredentialLocation): void => {
    const value = JSON.stringify({
        endpoint: "https://push.example/subscription",
        keys: { auth: "秘密" },
    });
    const plaintext = `{\n  "value": ${JSON.stringify(value)}, "purpose": ${JSON.stringify(purpose)}, "extra": [1, { "preserved": true }]\n}\n`;
    const original = source.encrypt(plaintext);
    const transformed = rekey(original, location);
    assert.equal(typeof transformed, "string");
    assert.ok(transformed);
    assert.notEqual(transformed, original);
    assert.equal(destination.decrypt(transformed), plaintext);
    assert.throws(() => source.decrypt(transformed), DecryptionError);
    const restored = createCredentialRekeyer(destination, source)(
        transformed,
        location,
    );
    assert.ok(restored);
    assert.equal(source.decrypt(restored), plaintext);
    assert.equal(rekey(null, location), null);
    assert.equal(rekey("", location), "");
    assert.equal(source.decrypt(original), plaintext);
};

test("credential inventory covers every configured secret column", () => {
    assert.deepEqual(
        [...secretConfigKeys].sort(),
        [...configurationColumns].sort(),
    );
});

for (const key of configurationColumns) {
    test(`rekey preserves ${key} and its exact authenticated plaintext`, () => {
        roundTrip(`instance-config:${key}`, { kind: "instance-config", key });
    });
}

for (const { kind, purpose } of userFixtures) {
    test(`rekey preserves ${kind} credentials bound to the row user`, () => {
        roundTrip(purpose, { kind, user: "existing-owner" });
    });
}

test("rekey rejects wrong original keys, changed content, owner swaps and field swaps", () => {
    const location = { kind: "discord", user: "alice" } as const;
    const original = source.encrypt(
        JSON.stringify({
            purpose: "stash:notifications:discord:alice",
            value: "sensitive-webhook",
        }),
    );
    const wrongSource = createCredentialRekeyer(destination, source);
    rekeyFailure(() => wrongSource(original, location));
    rekeyFailure(() => rekey(`${original.slice(0, -5)}AAAAA`, location));
    rekeyFailure(() => rekey(original, { ...location, user: "bob" }));
    rekeyFailure(() => rekey(original, { kind: "push", user: "alice" }));
    rekeyFailure(() => rekey(original, { kind: "stripe", user: "alice" }));
    const config = source.encrypt(
        JSON.stringify({
            purpose: "instance-config:redbark_api_key",
            value: "private",
        }),
    );
    rekeyFailure(() =>
        rekey(config, { kind: "instance-config", key: "stash_api_key" }),
    );
    const push = source.encrypt(
        JSON.stringify({
            purpose: "stash:notifications:push:alice",
            value: "{}",
        }),
    );
    rekeyFailure(() => rekey(push, { kind: "push", user: "subscription-id" }));
});

test("malformed authenticated payloads and legacy/plaintext values fail closed", () => {
    const location = { kind: "stripe", user: "alice" } as const;
    for (const plaintext of [
        "not JSON",
        "null",
        "[]",
        '"secret"',
        '{"purpose":"stash:stripe:alice"}',
        '{"purpose":"stash:stripe:alice","value":null}',
        '{"purpose":"stash:stripe:alice","value":42}',
        '{"value":"private"}',
    ]) {
        rekeyFailure(() => rekey(source.encrypt(plaintext), location));
    }
    for (const value of [
        "rk_test_plaintext",
        "v1:legacy-envelope",
        "stash:v1:legacy-envelope",
    ]) {
        rekeyFailure(() => rekey(value, location));
    }
    rekeyFailure(() => rekey(null, { kind: "stripe", user: "" }));
});

test("encryption of an authenticated empty value remains encrypted", () => {
    const plaintext = '{"purpose":"stash:stripe:alice","value":""}';
    const result = rekey(source.encrypt(plaintext), {
        kind: "stripe",
        user: "alice",
    });
    assert.ok(result);
    assert.equal(destination.decrypt(result), plaintext);
});

test("unknown columns, malformed locations and non-string values fail safely at runtime", () => {
    for (const location of [
        null,
        {},
        { kind: "unknown", user: "alice" },
        { kind: "stripe", user: 123 },
        { kind: "instance-config", key: "instance_name" },
    ]) {
        rekeyFailure(() => Reflect.apply(rekey, undefined, [null, location]));
    }
    for (const value of [undefined, false, 123, {}]) {
        rekeyFailure(() =>
            Reflect.apply(rekey, undefined, [
                value,
                { kind: "stripe", user: "alice" },
            ]),
        );
    }
});

test("destination failures expose no credential or underlying diagnostics", () => {
    const plaintext = '{"purpose":"stash:stripe:alice","value":"private"}';
    const failing = createCredentialRekeyer(source, {
        decrypt: destination.decrypt,
        encrypt: () => {
            throw new Error("Sensitive destination diagnostic");
        },
    });
    rekeyFailure(() =>
        failing(source.encrypt(plaintext), { kind: "stripe", user: "alice" }),
    );
});

test("rekey output is accepted by actual Stripe and notification credential readers", async () => {
    const { stdout, stderr } = await promisify(execFile)(
        process.execPath,
        [
            "--import",
            "tsx",
            "--conditions=react-server",
            "--input-type=module",
            "--eval",
            `
            import assert from "node:assert/strict";
            const { createEncryption } = await import("@repo/crypto/encryption");
            const { createCredentialRekeyer } = await import("@repo/database/recovery/credentials");
            const { encryptStripeKey, decryptStripeKey } = await import("@repo/database/stripe/credentials");
            const { seal, unseal } = await import("@repo/notifications/secrets");
            const deployment = createEncryption("ab".repeat(32));
            const other = createEncryption("cd".repeat(32));
            const outward = createCredentialRekeyer(deployment, other);
            const inward = createCredentialRekeyer(other, deployment);
            const stripe = "rk_test_" + "x".repeat(20);
            const location = { kind: "stripe", user: "alice" };
            const moved = outward(encryptStripeKey(stripe, "alice"), location);
            assert.equal(JSON.parse(other.decrypt(moved)).value, stripe);
            assert.equal(decryptStripeKey(inward(moved, location), "alice"), stripe);
            for (const kind of ["discord", "push"]) {
                const value = kind === "push" ? JSON.stringify({ endpoint: "https://push.example", keys: { p256dh: "test", auth: "test" } }) : "https://discord.com/api/webhooks/test/private";
                const row = { kind, user: "alice" };
                const moved = outward(seal(value, kind + ":alice"), row);
                assert.equal(unseal(inward(moved, row), kind + ":alice"), value);
            }
            console.log("existing-readers-compatible");
        `,
        ],
        {
            env: { ...process.env, STASH_ENCRYPTION_KEY: "ab".repeat(32) },
            timeout: 15_000,
            windowsHide: true,
        },
    );
    assert.equal(stdout.trim(), "existing-readers-compatible");
    assert.equal(stderr, "");
});
