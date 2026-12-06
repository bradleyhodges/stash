import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";

import { decode as decodeLegacy, encode } from "next-auth/jwt";

import { createRestoreEpochAuth } from "../restore-epoch";

const secret = randomBytes(32).toString("hex");
const epoch = randomUUID();

test("new sessions use a distinct authenticated format and retain the existing claims", async () => {
    const auth = createRestoreEpochAuth(async () => epoch);
    const claims = {
        sub: "admin",
        stashRestoreEpoch: epoch,
        stashSessionOnly: true,
    };
    const token = await auth.encode({ secret, token: claims });
    const second = await auth.encode({ secret, token: claims });
    assert.match(token, /^stash-session\.v2\./);
    assert.notEqual(token, second);
    await assert.rejects(decodeLegacy({ secret, token }));

    const decoded = await auth.decode({ secret, token });
    assert.equal(decoded?.sub, claims.sub);
    assert.equal(decoded?.stashRestoreEpoch, epoch);
    assert.equal(decoded?.stashSessionOnly, true);
    assert.equal(Number(decoded?.exp) - Number(decoded?.iat), 30 * 86400);
    assert.equal(typeof decoded?.jti, "string");
});

test("expired, tampered and cross-purpose cookies cannot authenticate", async () => {
    let readCount = 0;
    const auth = createRestoreEpochAuth(async () => {
        readCount++;
        return null;
    });
    const expired = await auth.encode({
        secret,
        token: { sub: "admin" },
        maxAge: -120,
    });
    const future = await auth.encode({
        secret,
        token: { sub: "admin", nbf: Math.floor(Date.now() / 1000) + 120 },
    });
    const token = await auth.encode({ secret, token: { sub: "admin" } });
    const parts = token.split(".");
    parts[3] = (parts[3].startsWith("a") ? "b" : "a") + parts[3].slice(1);
    const tampered = parts.join(".");
    const auxiliary = await auth.encode({
        secret,
        salt: "auxiliary-cookie",
        token: { sub: "admin" },
    });
    for (const rejected of [expired, future, tampered, auxiliary])
        assert.equal(await auth.decode({ secret, token: rejected }), null);

    assert.equal(await auth.decode({ secret: "wrong", token }), null);
    assert.equal(readCount, 0);
});

test("legacy tokens survive no-restore and require an immutable matching epoch after restore", async () => {
    let current: string | null = null;
    const auth = createRestoreEpochAuth(async () => current);
    const old = await encode({ secret, token: { sub: "admin" } });
    assert.equal((await auth.decode({ secret, token: old }))?.sub, "admin");
    current = epoch;
    assert.equal(await auth.decode({ secret, token: old }), null);
    const stamped = await auth.jwt({
        token: { sub: "ignored" },
        user: { id: "admin" },
        account: { type: "credentials", provider: "credentials" },
        trigger: "signIn",
    });
    assert.equal(stamped.stashRestoreEpoch, epoch);
    assert.equal(stamped.sub, "admin");
    const valid = await auth.encode({ secret, token: stamped });
    assert.equal((await auth.decode({ secret, token: valid }))?.sub, "admin");
    const updated = await auth.jwt({
        token: stamped,
        trigger: "update",
        session: { stashRestoreEpoch: "forged", sub: "attacker" },
    });
    assert.equal(updated.stashRestoreEpoch, epoch);
    assert.equal(updated.sub, "admin");
    current = randomUUID();
    assert.equal(
        await auth.decode({
            secret,
            token: await auth.encode({ secret, token: updated }),
        }),
        null,
    );
    for (const value of [undefined, null, 1, {}, "wrong"]) {
        assert.equal(
            await auth.decode({
                secret,
                token: await encode({
                    secret,
                    token: { sub: "admin", stashRestoreEpoch: value },
                }),
            }),
            null,
        );
    }
});

test("only verified credentials sign-in stamps the epoch, and lookup failures are safe and closed", async () => {
    let calls = 0;
    const auth = createRestoreEpochAuth(async () => {
        calls++;
        return epoch;
    });
    const token = { sub: "admin" };
    const update = await auth.jwt({
        token,
        user: { id: "attacker" },
        account: { type: "credentials", provider: "credentials" },
        trigger: "update",
        session: { stashRestoreEpoch: epoch },
    });
    assert.deepEqual(update, token);
    assert.equal(calls, 0);
    const signedIn = await auth.jwt({
        token,
        user: { id: "admin", stashSessionOnly: true },
        account: { type: "credentials", provider: "credentials" },
        trigger: "signIn",
    });
    assert.equal(signedIn.stashSessionOnly, true);
    assert.equal(calls, 1);
    assert.equal(await auth.decode({ secret, token: "invalid-cookie" }), null);
    assert.equal(calls, 1);
    const unavailable = createRestoreEpochAuth(async () => {
        throw new Error("sensitive database URL");
    });
    const signed = await encode({ secret, token });
    await assert.rejects(unavailable.decode({ secret, token: signed }), {
        message: "Authentication is temporarily unavailable",
    });
    await assert.rejects(
        unavailable.jwt({
            token,
            user: { id: "admin" },
            account: { type: "credentials", provider: "credentials" },
            trigger: "signIn",
        }),
        { message: "Authentication is temporarily unavailable" },
    );
    await assert.rejects(
        createRestoreEpochAuth(async () => "invalid epoch").decode({
            secret,
            token: signed,
        }),
        { message: "Authentication is temporarily unavailable" },
    );
});
