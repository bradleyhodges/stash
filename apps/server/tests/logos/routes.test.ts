import assert from "node:assert/strict";
import { test } from "node:test";

import { JobAccessError } from "@repo/database/jobs/types";
import { merchantDetails } from "@repo/database/merchants/identity";
import Fastify from "fastify";
import { encode } from "next-auth/jwt";

import { createSessionBoundary } from "../../src/lib/admin.js";
import { logoRoutes } from "../../src/services/logos/routes.js";

test("merchant aliases require ownership and use stored recognized identity only", async (t) => {
    let owned = false;
    const identities: unknown[] = [];
    const app = Fastify();
    await app.register(
        logoRoutes(
            {
                website: async () => null,
                merchant: async (identity) => {
                    identities.push(identity);

                    return null;
                },
            },
            {
                actor: () => "current-user",
                merchantIdentity: async (actor, id) => {
                    assert.equal(actor, "current-user");
                    assert.equal(id, "01ARZ3NDEKTSV4RRFFQ69G5FAV");

                    return owned
                        ? merchantDetails({
                              brand: "Canonical Brand",
                              domain: null,
                          })
                        : null;
                },
            },
        ),
    );
    t.after(() => app.close());
    const path = "/logos/merchants/merchant_01ARZ3NDEKTSV4RRFFQ69G5FAV";
    assert.equal((await app.inject(path)).statusCode, 404);
    assert.equal(identities.length, 0);
    owned = true;
    assert.equal((await app.inject(path)).statusCode, 404);
    assert.equal(identities.length, 1);
    assert.equal((identities[0] as { brand: string }).brand, "Canonical Brand");
    assert.equal((await app.inject(`${path}?brand=untrusted`)).statusCode, 400);
    assert.equal(identities.length, 1);
});

test("artwork requires a current signed-in user, rejects extra/private input and cross-site requests", async (t) => {
    let exists = true,
        reads = 0;
    const boundary = createSessionBoundary({
        readRestoreEpoch: async () => null,
        secret: () => "logo-test-secret-with-at-least-32-characters",
        configuredOrigin: async () => "https://stash.example.com",
        checkUser: async (actor) => {
            if (actor !== "member" || !exists)
                throw new JobAccessError("Sign in to continue", 401);
        },
    });
    const app = Fastify();
    app.addHook("onRequest", boundary.authorize);
    await app.register(
        logoRoutes(
            {
                merchant: async () => null,
                website: async () => {
                    reads++;

                    return {
                        bytes: Buffer.from("verified"),
                        contentType: "image/webp",
                        sha256: "a".repeat(64),
                        sha512: "b".repeat(128),
                        cacheSeconds: 0,
                    };
                },
            },
            { actor: boundary.actor },
        ),
    );
    t.after(() => app.close());
    const token = await encode({
        secret: "logo-test-secret-with-at-least-32-characters",
        token: { sub: "member" },
    });
    const headers = { cookie: `__Secure-next-auth.session-token=${token}` };
    assert.equal(
        (await app.inject("/logos?domain=example.com")).statusCode,
        401,
    );
    assert.equal(
        (
            await app.inject({
                url: "/logos?domain=example.com",
                headers: {
                    cookie: `__Secure-next-auth.session-token=${token}x`,
                },
            })
        ).statusCode,
        401,
    );
    for (const url of [
        "/logos?domain=example.com&brand=secret",
        "/logos?domain=127.0.0.1",
        "/logos?domain=example.com&domain=evil.com",
        `/logos?merchantHash=${"a".repeat(64)}`,
    ]) {
        assert.equal((await app.inject({ url, headers })).statusCode, 400);
    }
    assert.equal(
        (
            await app.inject({
                url: "/logos?domain=example.com",
                headers: { ...headers, "sec-fetch-site": "cross-site" },
            })
        ).statusCode,
        403,
    );
    const accepted = await app.inject({
        url: "/logos?domain=example.com",
        headers,
    });
    assert.equal(accepted.statusCode, 200);
    assert.equal(accepted.headers["content-type"], "image/webp");
    assert.equal(accepted.headers["cache-control"], "private, no-store");
    assert.equal(accepted.headers.etag, `"${"b".repeat(128)}"`);
    assert.equal(accepted.body, "verified");
    assert.equal(reads, 1);
    exists = false;
    assert.equal(
        (await app.inject({ url: "/logos?domain=example.com", headers }))
            .statusCode,
        401,
    );
    assert.equal(reads, 1);
});
