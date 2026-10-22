import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import pg from "pg";
import { migrateDatabase } from "../scripts/migrations.mjs";

test("fresh bootstrap, imported function repair, idempotency, and runtime grants", async () => {
    assert.ok(
        process.env.DATABASE_URL,
        "DATABASE_URL is required for isolated integration database",
    );
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    const name = `stash_migration_test_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    let database;
    try {
        await admin.query(`CREATE DATABASE "${name}"`);
        const url = new URL(process.env.DATABASE_URL);
        url.pathname = `/${name}`;
        database = new pg.Client({ connectionString: url.toString() });
        await database.connect();
        await migrateDatabase(database);
        await migrateDatabase(database);
        const seed = (
            await readFile(
                new URL(
                    "../drizzle/bootstrap/0002-instance-defaults.sql",
                    import.meta.url,
                ),
                "utf8",
            )
        ).replace(/\r\n/g, "\n");
        const windowsHash = createHash("sha256")
            .update(seed.replace(/\n/g, "\r\n"))
            .digest("hex");
        await database.query(
            "UPDATE stash.schema_migration SET sha256=$1 WHERE name='0002-instance-defaults.sql'",
            [windowsHash],
        );
        await migrateDatabase(database);
        assert.equal(
            (
                await database.query(
                    "SELECT sha256 FROM stash.schema_migration WHERE name='0002-instance-defaults.sql'",
                )
            ).rows[0].sha256,
            createHash("sha256").update(seed).digest("hex"),
        );
        assert.equal(
            (
                await database.query(
                    "SELECT count(*)::int count FROM stash.application_settings",
                )
            ).rows[0].count,
            1,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT count(*)::int count FROM stash.transaction_category",
                )
            ).rows[0].count,
            24,
        );
        const functions =
            await database.query(`SELECT count(*)::int count FROM pg_proc
            WHERE pronamespace='stash'::regnamespace AND prosrc LIKE '%public.%'`);
        assert.equal(functions.rows[0].count, 0);
        const ids = await database.query("SELECT stash.generate_ulid() AS id");
        assert.match(ids.rows[0].id, /^[0-9A-HJKMNP-TV-Z]{26}$/);
        await database.query("BEGIN");
        await database.query("SET LOCAL ROLE stash_app");
        await database.query(`INSERT INTO stash."user" (id,username,email,password)
            VALUES ('migration-test','migration-test','migration@example.invalid','not-a-real-password')`);
        assert.equal(
            (await database.query('SELECT id FROM stash."user"')).rows.length,
            1,
        );
        const feed = await database.query(
            "SELECT stash.stash_transaction_feed('migration-test') AS result",
        );
        assert.equal(feed.rows[0].result.total, 0);
        await database.query("ROLLBACK");
        assert.equal(
            (await database.query('SELECT id FROM stash."user"')).rows.length,
            0,
        );
        await database.query(
            "UPDATE stash.schema_migration SET sha256='tampered' WHERE name='0002-instance-defaults.sql'",
        );
        await assert.rejects(
            migrateDatabase(database),
            /Migration checksum changed/,
        );
    } finally {
        await database?.end();
        // The name is generated here, never derived from an existing user database.
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
