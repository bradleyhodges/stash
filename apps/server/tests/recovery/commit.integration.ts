import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";

import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import {
    hasRecoveryCommit,
    recordRecoveryCommit,
} from "../../src/services/recovery/commit.js";
import {
    liveRecoveryIdentity,
    withLiveRecoveryDatabase,
} from "../../src/services/recovery/live-database.js";

test("recovery evidence commits atomically, survives reconnect and is inaccessible to the runtime role", async () => {
    assert.ok(process.env.DATABASE_URL);
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    const name = `stash_recovery_commit_test_${randomBytes(8).toString("hex")}`;
    let client: pg.Client | undefined;
    let reader: pg.Client | undefined;
    await admin.connect();
    try {
        await admin.query(`CREATE DATABASE "${name}"`);
        const url = new URL(process.env.DATABASE_URL);
        url.pathname = `/${name}`;
        client = new pg.Client({ connectionString: url.href });
        await client.connect();
        await migrateDatabase(client);
        const id = randomUUID();
        await assert.rejects(recordRecoveryCommit(client, id), {
            code: "25P01",
        });
        await client.query("BEGIN");
        await recordRecoveryCommit(client, id);
        assert.equal(await hasRecoveryCommit(client, id), true);
        await client.query("ROLLBACK");
        assert.equal(await hasRecoveryCommit(client, id), false);
        await client.query("BEGIN");
        await recordRecoveryCommit(client, id);
        await client.query("COMMIT");
        reader = new pg.Client({ connectionString: url.href });
        await reader.connect();
        assert.equal(await hasRecoveryCommit(reader, id), true);
        const env = {
            DATABASE_URL: url.href,
            MIGRATION_DATABASE_URL: url.href,
        };
        assert.equal(
            await withLiveRecoveryDatabase(
                env,
                AbortSignal.timeout(5000),
                (connection) => hasRecoveryCommit(connection, id),
            ),
            true,
        );
        const other = new URL(url);
        other.pathname = "/another_database";
        assert.notEqual(
            liveRecoveryIdentity(env),
            liveRecoveryIdentity({ DATABASE_URL: other.href }),
        );
        await assert.rejects(
            withLiveRecoveryDatabase(
                { ...env, MIGRATION_DATABASE_URL: other.href },
                AbortSignal.timeout(5000),
                async () => assert.fail("Mismatched owner must not connect"),
            ),
            /same database/,
        );
        assert.equal(await hasRecoveryCommit(reader, randomUUID()), false);
        await client.query("BEGIN");
        await recordRecoveryCommit(client, id);
        await assert.rejects(
            recordRecoveryCommit(client, randomUUID()),
            /different recovery/,
        );
        await client.query("COMMIT");
        await client.query("SET ROLE stash_app");
        await assert.rejects(hasRecoveryCommit(client, id), { code: "42501" });
        await assert.rejects(
            client.query("DELETE FROM stash.recovery_commit"),
            { code: "42501" },
        );
        await client.query("RESET ROLE");
        assert.equal(await hasRecoveryCommit(client, id), true);
    } finally {
        await reader?.end();
        await client?.end();
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
