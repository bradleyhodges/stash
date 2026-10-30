import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { createRestoreEpochAuth } from "@repo/auth/restore-epoch";
import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import { encode } from "next-auth/jwt";
import pg from "pg";

test("runtime authentication sees only the atomic restore epoch and cannot access or change its marker", async () => {
    const configured =
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    assert.ok(configured);
    const owner = new pg.Client({ connectionString: configured });
    await owner.connect();
    const name = `stash_auth_epoch_${randomBytes(10).toString("hex")}`;
    let database: pg.Client | undefined;
    let runtime: pg.Client | undefined;
    try {
        await owner.query(`CREATE DATABASE "${name}"`);
        const url = new URL(configured);
        url.pathname = `/${name}`;
        database = new pg.Client({ connectionString: url.href });
        runtime = new pg.Client({ connectionString: url.href });
        await database.connect();
        await migrateDatabase(database);
        await runtime.connect();
        await runtime.query("SET ROLE stash_app");
        const runtimeClient = runtime;
        const read = async () =>
            (
                await runtimeClient.query(
                    "SELECT stash.auth_restore_epoch() AS epoch",
                )
            ).rows[0].epoch;
        assert.equal(await read(), null);
        const secret = randomBytes(32).toString("hex");
        const auth = createRestoreEpochAuth(read);
        const old = await encode({ secret, token: { sub: "old-owner" } });
        assert.equal(
            (await auth.decode({ secret, token: old }))?.sub,
            "old-owner",
        );
        const permissions = (
            await database.query(
                "SELECT p.prosecdef,p.proconfig,EXISTS(SELECT 1 FROM pg_catalog.aclexplode(p.proacl) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='stash' AND p.proname='auth_restore_epoch'",
            )
        ).rows[0];
        assert.equal(permissions.prosecdef, true);
        assert.deepEqual(permissions.proconfig, ["search_path=pg_catalog"]);
        assert.equal(permissions.public_execute, false);
        const operation = randomUUID();
        await database.query("BEGIN");
        await database.query(
            "INSERT INTO stash.recovery_commit(singleton,operation,committed_at) VALUES(true,$1,'2026-10-30 12:00:00.123456+00')",
            [operation],
        );
        assert.equal(await read(), null);
        await database.query("COMMIT");
        const epoch: string = await read();
        assert.match(
            epoch,
            /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
        );
        assert.notEqual(epoch, operation);
        // Changing a wall-clock timestamp cannot change the authentication generation.
        await database.query(
            "UPDATE stash.recovery_commit SET committed_at='2000-01-01T00:00:00Z'",
        );
        assert.equal(await read(), epoch);
        assert.equal(await auth.decode({ secret, token: old }), null);
        const fresh = await encode({
            secret,
            token: await auth.jwt({
                token: {},
                user: { id: "restored-owner" },
                account: { type: "credentials", provider: "credentials" },
                trigger: "signIn",
            }),
        });
        assert.equal(
            (await auth.decode({ secret, token: fresh }))?.sub,
            "restored-owner",
        );
        await runtime.query(
            "SET search_path=pg_temp; SET TIME ZONE 'Australia/Perth'",
        );
        assert.equal(await read(), epoch);
        await assert.rejects(
            runtime.query("SELECT operation FROM stash.recovery_commit"),
            { code: "42501" },
        );
        await assert.rejects(
            runtime.query(
                "UPDATE stash.recovery_commit SET committed_at=now()",
            ),
            { code: "42501" },
        );
        await assert.rejects(
            runtime.query("DELETE FROM stash.recovery_commit"),
            { code: "42501" },
        );
        await assert.rejects(
            runtime.query(
                "UPDATE stash.recovery_commit SET auth_epoch=gen_random_uuid()",
            ),
            { code: "42501" },
        );
        await assert.rejects(
            runtime.query(
                "CREATE OR REPLACE FUNCTION stash.auth_restore_epoch() RETURNS text LANGUAGE sql AS 'SELECT NULL::text'",
            ),
            { code: "42501" },
        );
    } finally {
        await runtime?.end();
        await database?.end();
        await owner.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await owner.end();
    }
});
