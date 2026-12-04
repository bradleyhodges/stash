import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";

process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const { createStripeReader } = await import(
    "../../../../../../packages/database/stripe/client.ts"
);
const { decryptStripeKey, encryptStripeKey } = await import(
    "../../../../../../packages/database/stripe/credentials.ts"
);
const { encrypt } = await import("../../../../../../packages/crypto/index.ts");

const key = `rk_test_${"x".repeat(32)}`;
const row = {
    id: "txn_example",
    amount: 50000,
    fee: 500,
    net: 49500,
    created: 1700000000,
    currency: "aud",
    status: "available",
    type: "charge",
    reporting_category: "charge",
    description: "Rent",
    source: {
        id: "ch_example",
        customer: "cus_tenant",
        metadata: { property: "house" },
        billing_details: { email: "not-retained@example.test" },
    },
};

test("credentials are randomised, authenticated and bound to their owner", () => {
    const a = encryptStripeKey(key, "one");
    assert.match(a, /^v2\./);
    assert.notEqual(a, encryptStripeKey(key, "one"));
    assert.equal(decryptStripeKey(a, "one"), key);
    assert.throws(
        () => decryptStripeKey(a, "two"),
        /invalid_credential_envelope/,
    );
    const parts = a.split(".");
    const ciphertext = Buffer.from(parts[3], "base64url");
    ciphertext[0] ^= 1;
    parts[3] = ciphertext.toString("base64url");
    assert.throws(
        () => decryptStripeKey(parts.join("."), "one"),
        /invalid_credential_envelope/,
    );
    assert.throws(
        () => decryptStripeKey(key, "one"),
        /invalid_credential_envelope/,
    );
    assert.throws(
        () => decryptStripeKey("stash:v1:legacy", "one"),
        /invalid_credential_envelope/,
    );
    assert.throws(
        () =>
            decryptStripeKey(
                encrypt(
                    JSON.stringify({
                        purpose: "stash:stripe:one",
                        value: "sk_test_unrestricted",
                    }),
                ),
                "one",
            ),
        /invalid_credential_envelope/,
    );
    assert.throws(
        () => encryptStripeKey("sk_test_unrestricted", "one"),
        /restricted_key_required/,
    );
});

test("uses read-only bounded versioned requests and drops sensitive charge fields", async () => {
    let seen;
    const reader = createStripeReader(key, async (url, init) => {
        seen = { url, init };

        return Response.json({ data: [row], has_more: true });
    });
    const result = await reader.list(0, 1800000000, null);
    assert.equal(seen.init.method, "GET");
    assert.equal(seen.init.redirect, "error");
    assert.equal(seen.init.headers["Stripe-Version"], "2026-09-30.endive");
    assert.equal(new URL(seen.url).searchParams.get("limit"), "100");
    assert.equal(result.cursor, "txn_example");
    assert.equal(result.rows[0].customer_id, "cus_tenant");
    assert.equal(result.rows[0].currency, "AUD");
    assert.equal(result.rows[0].net, 49500);
    assert.equal(JSON.stringify(result).includes("not-retained"), false);
});

test("refunds preserve their signed gross, fee and net amounts", async () => {
    const reader = createStripeReader(key, async () =>
        Response.json({
            data: [
                {
                    ...row,
                    amount: -50000,
                    fee: 0,
                    net: -50000,
                    type: "refund",
                    source: "re_example",
                },
            ],
            has_more: false,
        }),
    );
    const result = await reader.list(0, 1800000000, null);
    assert.equal(result.rows[0].amount, -50000);
    assert.equal(result.rows[0].customer_id, null);
    assert.equal(result.complete, true);
});

test("retains all 50 supported metadata fields for attribution", async () => {
    const metadata = Object.fromEntries(
        Array.from({ length: 50 }, (_, i) => [`field${i}`, `value${i}`]),
    );
    const result = await createStripeReader(key, async () =>
        Response.json({
            data: [{ ...row, source: { ...row.source, metadata } }],
            has_more: false,
        }),
    ).list(0, 1800000000, null);
    assert.deepEqual(result.rows[0].metadata, metadata);
});

for (const [name, data] of [
    ["inconsistent ledger", { data: [{ ...row, net: 1 }], has_more: false }],
    ["empty infinite pagination", { data: [], has_more: true }],
    ["duplicate page IDs", { data: [row, row], has_more: false }],
    [
        "unsafe integer",
        {
            data: [{ ...row, amount: Number.MAX_SAFE_INTEGER + 1 }],
            has_more: false,
        },
    ],
])
    test(`rejects ${name}`, async () => {
        await assert.rejects(
            createStripeReader(key, async () => Response.json(data)).list(
                0,
                1800000000,
                null,
            ),
            /stripe_invalid_response/,
        );
    });

test("provider errors expose safe codes, never body or key", async () => {
    for (const [status, code] of [
        [401, "stripe_credentials"],
        [403, "stripe_permissions"],
        [429, "stripe_rate_limited"],
        [500, "stripe_unavailable"],
    ]) {
        const reader = createStripeReader(
            key,
            async () => new Response(`sensitive ${key}`, { status }),
        );
        await assert.rejects(reader.account(), new RegExp(`^Error: ${code}$`));
    }
});

test("response limit rejects oversized payload before parsing", async () => {
    const reader = createStripeReader(
        key,
        async () => new Response("x".repeat(2_100_000)),
    );
    await assert.rejects(reader.account(), /stripe_invalid_response/);
});

test("invalid cursor cannot change endpoint or forward credentials", async () => {
    let calls = 0;
    const reader = createStripeReader(key, async () => {
        calls++;

        return Response.json({});
    });
    await assert.rejects(reader.list(0, 1, "https://example.test"));
    await assert.rejects(reader.transaction("../charges"));
    assert.equal(calls, 0);
});
