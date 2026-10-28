import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { JobAccessError } from "@repo/database/jobs/types";
import Fastify from "fastify";
import { encode } from "next-auth/jwt";

import { jobRoutes } from "../../src/jobs/routes.js";
import { createAdministratorBoundary } from "../../src/lib/admin.js";

const secret = "job-admin-test-secret-with-at-least-32-characters";
const origin = "https://stash.example.test";
const csrf = "a".repeat(128);
test("job commands use signed cookie identity, live admin lookup, origin and CSRF without running jobs", async (t) => {
    let admin = true;
    const commands: unknown[] = [];
    const boundary = createAdministratorBoundary({
        secret: () => secret,
        configuredOrigin: async () => origin,
        checkAdministrator: async (actor) => {
            if (actor !== "admin" || !admin)
                throw new JobAccessError("Administrator access required", 403);
        },
    });
    const app = Fastify();
    app.addHook("onRequest", boundary.authorize);
    await app.register(
        jobRoutes(
            {
                read: async () => ({
                    schedules: [],
                    runs: [],
                    nextCursor: null,
                }),
                command: async (actor, input) => {
                    commands.push({ actor, input });

                    return { runId: "01J00000000000000000000000" };
                },
            },
            boundary.actor,
        ),
        { prefix: "/_core/admin" },
    );
    t.after(() => app.close());
    const token = await encode({
        secret,
        token: { sub: "admin", role: "member" },
    });
    const cookies = `__Secure-next-auth.session-token=${token}; csrfToken=${csrf}`;
    const payload = { action: "run", jobId: "wealth", requestId: randomUUID() };
    const send = (headers: Record<string, string>, data: unknown = payload) =>
        app.inject({
            method: "POST",
            url: "/_core/admin/jobs/commands",
            headers,
            payload: data as object,
        });
    const headers = { cookie: cookies, origin, "x-portal-csrf-token": csrf };
    assert.equal(
        (await send({ origin, authorization: `Bearer ${token}` })).statusCode,
        401,
    );
    assert.equal(
        (
            await send({
                ...headers,
                cookie: `__Secure-next-auth.session-token=${token}x; csrfToken=${csrf}`,
            })
        ).statusCode,
        401,
    );
    assert.equal(
        (await send({ ...headers, origin: "https://attacker.example" }))
            .statusCode,
        403,
    );
    assert.equal(
        (await send({ ...headers, "x-portal-csrf-token": "b".repeat(128) }))
            .statusCode,
        403,
    );
    assert.equal(
        (
            await send({
                ...headers,
                "x-portal-csrf-token": "",
                "x-portal-csrf-render-token": csrf,
            })
        ).statusCode,
        403,
    );
    assert.equal(
        (await send(headers, { ...payload, arbitrary: "private" })).statusCode,
        400,
    );
    assert.equal(
        (await send(headers, { ...payload, arbitrary: "x".repeat(17000) }))
            .statusCode,
        413,
    );
    const accepted = await send(headers);
    assert.equal(accepted.statusCode, 202);
    assert.equal(accepted.headers["cache-control"], "private, no-store");
    assert.equal(accepted.headers.vary, "Cookie");
    assert.deepEqual(commands, [{ actor: "admin", input: payload }]);
    const chunked = {
        cookie: `__Secure-next-auth.session-token.1=${token.slice(40)}; __Secure-next-auth.session-token.0=${token.slice(0, 40)}`,
    };
    assert.equal(
        (await app.inject({ url: "/_core/admin/jobs", headers: chunked }))
            .statusCode,
        200,
    );
    admin = false;
    assert.equal((await send(headers)).statusCode, 403);
    const memberToken = await encode({
        secret,
        token: { sub: "member", role: "admin" },
    });
    assert.equal(
        (
            await send({
                ...headers,
                cookie: `__Secure-next-auth.session-token=${memberToken}; csrfToken=${csrf}`,
            })
        ).statusCode,
        403,
    );
    assert.equal(commands.length, 1);
});
