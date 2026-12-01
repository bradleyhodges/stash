import assert from "node:assert/strict";
import { test } from "node:test";

import { createCredentialAttemptLimit } from "../credential-attempts";

const verified = async (): Promise<string> => "verified";

test("credential attempts share each account's budget across addresses and expire after a minute", async () => {
    let now = 0;
    const limit = createCredentialAttemptLimit(() => now);
    for (let index = 1; index <= 10; index++)
        assert.equal(
            await limit("alice", `192.0.2.${index}`, verified),
            "verified",
        );

    now = 59_999;
    assert.equal(await limit("alice", "192.0.2.11", verified), null);
    assert.equal(await limit("bob", "192.0.2.11", verified), "verified");

    now = 60_000;
    assert.equal(await limit("alice", "192.0.2.11", verified), "verified");
});

test("credential attempts also share a budget by client address and group missing addresses", async () => {
    const limit = createCredentialAttemptLimit();
    for (let index = 1; index <= 30; index++) {
        assert.equal(
            await limit(`account-${index}`, "192.0.2.1", verified),
            "verified",
        );
        assert.equal(
            await limit(`unaddressed-${index}`, undefined, verified),
            "verified",
        );
    }

    assert.equal(await limit("alice", "192.0.2.1", verified), null);
    assert.equal(await limit("alice", "unknown", verified), null);
    assert.equal(await limit("alice", "192.0.2.2", verified), "verified");
});

test("credential attempts reserve concurrent slots and release them after failure", async () => {
    const limit = createCredentialAttemptLimit();
    let finish: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
        finish = resolve;
    });
    const attempts = Array.from({ length: 4 }, () =>
        limit("alice", "192.0.2.1", async () => {
            await pending;
            throw new Error("Lookup unavailable");
        }),
    );

    assert.equal(await limit("bob", "192.0.2.2", verified), null);

    const results = Promise.allSettled(attempts);
    assert.ok(finish);
    finish();
    assert.ok((await results).every((result) => result.status === "rejected"));
    assert.equal(await limit("bob", "192.0.2.2", verified), "verified");
});
