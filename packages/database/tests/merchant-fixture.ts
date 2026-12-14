import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { TestContext } from "node:test";
import pg from "pg";
import { migrateDatabase } from "../scripts/migrations.mjs";
import { closeDatabase } from "../transaction";

/** Give each merchant scenario its own migrated database, including isolated test name filters. */
export const prepareMerchantDatabase = async (
    context: TestContext,
): Promise<void> => {
    const original = process.env.DATABASE_URL;
    assert.ok(original, "A local DATABASE_URL is required");
    const url = new URL(original);
    assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));

    // Only create and drop a generated fixture. Never run test writes on the supplied database
    const admin = new pg.Client({ connectionString: original });
    const name = `stash_merchant_test_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    try {
        await admin.query(`create database "${name}"`);
    } catch (error) {
        await admin.end();
        throw error;
    }
    url.pathname = `/${name}`;
    const db = new pg.Client({ connectionString: url.href });
    const key = process.env.STASH_ENCRYPTION_KEY;

    context.after(async () => {
        await closeDatabase();
        process.env.DATABASE_URL = original;
        if (key === undefined) delete process.env.STASH_ENCRYPTION_KEY;
        else process.env.STASH_ENCRYPTION_KEY = key;

        try {
            await admin.query(`drop database "${name}" with (force)`);
        } finally {
            await admin.end();
        }
    });

    // Select the new database before opening any application connections
    process.env.DATABASE_URL = url.href;
    process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    try {
        await db.connect();
        // The first migration creates cluster-wide roles shared by concurrent test files
        await admin.query("select pg_advisory_lock(782341, 901)");
        try {
            await migrateDatabase(db);
        } finally {
            await admin.query("select pg_advisory_unlock(782341, 901)");
        }
    } finally {
        await db.end();
    }
};
