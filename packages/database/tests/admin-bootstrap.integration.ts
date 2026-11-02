import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";

import { config } from "dotenv";
import pg from "pg";

import { bootstrapAdministrator } from "../../auth/bootstrap";
import { verifyPassword } from "../../auth/crypto";
import { migrateDatabase } from "../scripts/migrations.mjs";
import { closeDatabase } from "../transaction";

config({ path: ".env", quiet: true });
test("fresh installation provisions one administrator with a verifiable password", async () => {
    const original = process.env.DATABASE_URL;
    assert.ok(original);
    const admin = new pg.Client({ connectionString: original });
    const name = `stash_admin_test_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    let db: pg.Client | undefined;
    try {
        await admin.query(`CREATE DATABASE "${name}"`);
        const url = new URL(original);
        url.pathname = `/${name}`;
        process.env.DATABASE_URL = url.toString();
        db = new pg.Client({ connectionString: url.toString() });
        await db.connect();
        await migrateDatabase(db);
        const input = {
            username: "first-admin",
            email: "admin@example.invalid",
            password: "long-test-password-123",
            country: "AU",
            region: "WA",
        };
        await bootstrapAdministrator(input);
        const result = await db.query(
            'SELECT u.password,r.role FROM stash."user" u JOIN stash.user_role r ON r."user"=u.id',
        );
        assert.equal(result.rows.length, 1);
        assert.equal(result.rows[0].role, "admin");
        assert.equal(
            await verifyPassword(input.password, result.rows[0].password),
            true,
        );
        await assert.rejects(
            bootstrapAdministrator({ ...input, username: "another-admin" }),
            /already exists/,
        );
        assert.equal(
            (await db.query('SELECT count(*)::int count FROM stash."user"'))
                .rows[0].count,
            1,
        );
    } finally {
        await closeDatabase();
        process.env.DATABASE_URL = original;
        await db?.end();
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
