const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { decode, encode, getToken } = require("next-auth/jwt");

test("the default session decoder accepts an authenticated token", async () => {
    const secret = randomBytes(32).toString("hex");
    const token = await encode({ secret, token: { sub: "session-user" } });

    assert.equal((await decode({ secret, token })).sub, "session-user");
});

test("an unsigned token cannot authenticate a session", async () => {
    const secret = randomBytes(32).toString("hex");
    const header = Buffer.from(
        JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const payload = Buffer.from(
        JSON.stringify({
            sub: "forged-user",
            exp: Math.floor(Date.now() / 1000) + 3600,
        }),
    ).toString("base64url");
    const token = `${header}.${payload}.`;

    await assert.rejects(() => decode({ secret, token }));
    assert.equal(
        await getToken({
            secret,
            req: { headers: { authorization: `Bearer ${token}` }, cookies: {} },
        }),
        null,
    );
});

test("a token encrypted with another secret cannot authenticate a session", async () => {
    const token = await encode({
        secret: randomBytes(32).toString("hex"),
        token: { sub: "forged-user" },
    });

    await assert.rejects(() =>
        decode({ secret: randomBytes(32).toString("hex"), token }),
    );
});
