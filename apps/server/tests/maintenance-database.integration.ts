import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import pg from "pg";

import { createDatabaseDependencies } from "../src/database.js";

test("snapshot database barrier stops only the supervisor's exact web sessions, including pending writes", async () => {
    assert.ok(process.env.DATABASE_URL);
    const name = `stash_barrier_${randomUUID().replaceAll("-", "")}`;
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const tag = `stash-web-${randomUUID()}`;
    const web = new pg.Client({
        connectionString: url.href,
        application_name: tag,
    });
    const other = new pg.Client({
        connectionString: url.href,
        application_name: `stash-web-${randomUUID()}`,
    });
    web.on("error", () => {});
    const dependencies = createDatabaseDependencies({
        DATABASE_URL: url.href,
        STASH_WEB_DATABASE_APPLICATION_NAME: tag,
    });
    try {
        await web.connect();
        await other.connect();
        assert.equal(
            await dependencies.postgresVersion(new AbortController().signal),
            (
                await other.query(
                    "SELECT current_setting('server_version') AS version",
                )
            ).rows[0].version,
        );
        await other.query("CREATE TABLE public.snapshot_fixture (value int)");
        const write = web
            .query(
                "SELECT pg_sleep(2); INSERT INTO public.snapshot_fixture VALUES (1)",
            )
            .then(
                () => true,
                () => false,
            );
        await delay(30);
        assert.ok(dependencies.quiesceWeb);
        await dependencies.quiesceWeb(new AbortController().signal);
        assert.equal(await write, false);
        assert.equal(
            (
                await other.query(
                    "SELECT count(*)::int AS count FROM public.snapshot_fixture",
                )
            ).rows[0].count,
            0,
        );
        assert.equal(
            (
                await other.query(
                    "SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND application_name=$1",
                    [tag],
                )
            ).rows[0].count,
            0,
        );
        assert.equal((await other.query("SELECT 1 AS ok")).rows[0].ok, 1);
    } finally {
        await dependencies.close();
        await web.end();
        await other.end();
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
