import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";

process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const { StripeReadError } = await import(
    "../../../../../../packages/database/stripe/client.ts"
);
const { syncStripe } = await import(
    "../../../../../../packages/database/stripe/sync.ts"
);

const claim = {
    id: "connection",
    user: "owner",
    encrypted_key: "encrypted",
    lease_token: "lease",
    sync_from: 0,
    sync_until: 100,
    sync_cursor: null,
};
function store() {
    const calls = [];

    return {
        calls,
        claim: async () => [claim],
        pending: async () => [],
        refresh: async (...args) => {
            calls.push(["refresh", ...args]);
        },
        release: async (...args) => {
            calls.push(["release", ...args]);
        },
        checkpoint: async (...args) => {
            calls.push(["checkpoint", ...args]);
        },
        fail: async (...args) => {
            calls.push(["fail", ...args]);
        },
    };
}
test("checkpoint follows each page and resume cursor while total work stays bounded", async () => {
    const db = store();
    let i = 0;
    const result = await syncStripe(db, new AbortController().signal, {
        decrypt: () => "key",
        reader: () => ({
            list: async (_from, _until, cursor) => {
                assert.equal(cursor, i === 0 ? null : "txn_1");
                i++;

                return {
                    rows: [{ id: `txn_${i}` }],
                    cursor: `txn_${i}`,
                    complete: false,
                };
            },
        }),
    });
    assert.equal(result.pages, 2);
    assert.equal(result.status, "pending");
    assert.equal(db.calls[0][2], "lease");
    assert.equal(db.calls[1][4], "txn_2");
});
test("failed page never advances cursor and diagnostics contain safe code", async () => {
    const db = store();
    const result = await syncStripe(db, new AbortController().signal, {
        decrypt: () => "secret",
        reader: () => ({
            list: async () => {
                throw new StripeReadError("stripe_rate_limited");
            },
        }),
    });
    assert.equal(result.failed, 1);
    assert.deepEqual(db.calls, [
        ["fail", "connection", "lease", "stripe_rate_limited"],
    ]);
});
test("pending refresh happens after new page is durable, with only one old entry per run", async () => {
    const db = store();
    db.pending = async () => ["txn_old", "txn_later"];
    await syncStripe(db, new AbortController().signal, {
        decrypt: () => "key",
        reader: () => ({
            transaction: async (id) => {
                assert.equal(db.calls[0][0], "checkpoint");

                return { id, status: "available" };
            },
            list: async () => ({
                rows: [{ id: "txn_1", status: "available" }],
                cursor: null,
                complete: true,
            }),
        }),
    });
    assert.deepEqual(db.calls[0][3], [{ id: "txn_1", status: "available" }]);
    assert.deepEqual(db.calls[1][3], [{ id: "txn_old", status: "available" }]);
    assert.equal(db.calls[2][0], "release");
});
test("failed pending refresh leaves new-page checkpoint intact and reports the failure", async () => {
    const db = store();
    db.pending = async () => ["txn_broken"];
    const result = await syncStripe(db, new AbortController().signal, {
        decrypt: () => "key",
        reader: () => ({
            list: async () => ({
                rows: [{ id: "txn_new" }],
                cursor: null,
                complete: true,
            }),
            transaction: async () => {
                throw new StripeReadError("stripe_unavailable");
            },
        }),
    });
    assert.equal(result.pages, 1);
    assert.equal(result.failed, 1);
    assert.equal(db.calls[0][0], "checkpoint");
    assert.equal(db.calls[0][5], true);
    assert.equal(db.calls[1][0], "fail");
});
test("lease rejection is reported rather than claiming a successful page", async () => {
    const db = store();
    db.checkpoint = async () => {
        throw new Error("lost lease");
    };
    const result = await syncStripe(db, new AbortController().signal, {
        decrypt: () => "key",
        reader: () => ({
            list: async () => ({ rows: [], cursor: null, complete: true }),
        }),
    });
    assert.equal(result.pages, 0);
    assert.equal(result.failed, 1);
});
