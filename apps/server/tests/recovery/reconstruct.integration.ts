import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import pg from "pg";

import { dumpDatabase } from "../../src/services/backups/database.js";
import {
    type RecoveryDatabaseReader,
    readRecoveryDatabase,
    restoreRecoveryDatabase,
} from "../../src/services/recovery/database.js";
import { reconstructRecoveryDataInTransaction } from "../../src/services/recovery/reconstruct.js";

test("trusted data reconstruction copies values without source SQL and rolls back unsafe candidates", async (t) => {
    const ownerUrl =
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    assert.ok(
        ownerUrl,
        "An owner URL is required for disposable test databases",
    );
    const owner = new pg.Client({ connectionString: ownerUrl });
    await owner.connect();
    const names = [0, 1].map(
        () => `stash_reconstruct_test_${randomBytes(10).toString("hex")}`,
    );
    const clients: pg.Client[] = [];
    const { migrateDatabase, migrationManifest } = await import(
        new URL(
            "../../../../packages/database/scripts/migrations.mjs",
            import.meta.url,
        ).href
    );
    try {
        for (const name of names) {
            await owner.query(`CREATE DATABASE "${name}"`);
            const url = new URL(ownerUrl);
            url.pathname = `/${name}`;
            const client = new pg.Client({ connectionString: url.href });
            clients.push(client);
            await client.connect();
            await migrateDatabase(client);
        }
        const [source, target] = clients;
        const migrations = await migrationManifest();
        const reader: RecoveryDatabaseReader = {
            migrations,
            signal: new AbortController().signal,
            query: (text, values) =>
                source.query(text, values ? [...values] : undefined),
        };
        await source.query(
            `INSERT INTO stash."user"(id,email,username) VALUES ('restore-a','a@example.invalid','restore-a'),('restore-b','b@example.invalid','restore-b')`,
        );
        await source.query(
            `INSERT INTO stash.user_role("user",role) VALUES ('restore-a','admin'),('restore-b','user')`,
        );
        await source.query(
            `INSERT INTO stash.holding("user",name,symbol,type,units,current_price,currency,price_date) VALUES ('restore-a','Precise holding','TEST','share',123456.12345678,0.12345678,'AUD','2026-10-30')`,
        );
        await source.query(
            `UPDATE stash.holding SET created_at='2026-10-30T01:02:03.123456Z' WHERE "user"='restore-a'`,
        );
        const connection = (
            await source.query(
                `INSERT INTO stash.user_redbark("user",remote_id) VALUES ('restore-a','fixture') RETURNING id`,
            )
        ).rows[0].id;
        const account = (
            await source.query(
                `INSERT INTO stash.redbark_account("user",user_redbark_id,remote_id) VALUES ('restore-a',$1,'fixture') RETURNING id`,
                [connection],
            )
        ).rows[0].id;
        await source.query(
            `INSERT INTO stash.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) VALUES ($1,$2,'{"current":{"amount":123456789.123456789},"currency":"AUD","note":"text; DROP TABLE stash.user"}',now(),now())`,
            [connection, account],
        );
        const merchant = (
            await source.query(
                `INSERT INTO stash.merchant(lookup_key,descriptor) VALUES ('fixture','Fixture') RETURNING id`,
            )
        ).rows[0].id;
        const logo = randomBytes(32);
        await source.query(
            `INSERT INTO stash.merchant_logo(merchant_id,content,content_type,domain,expires_at) VALUES($1,$2,'image/png','example.invalid',now()+interval '1 day')`,
            [merchant, logo],
        );

        await t.test(
            "copy remains in caller transaction and retains decimal and microsecond values",
            async () => {
                await source.query(
                    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
                );
                await target.query("BEGIN");
                try {
                    const result = await reconstructRecoveryDataInTransaction({
                        source: reader,
                        target,
                        signal: AbortSignal.timeout(30_000),
                    });
                    assert.ok(result.rows >= 4);
                    assert.equal(
                        (
                            await target.query(
                                `SELECT units::text FROM stash.holding`,
                            )
                        ).rows[0].units,
                        "123456.12345678",
                    );
                    assert.equal(
                        (
                            await target.query(
                                `SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS.US') AS instant FROM stash.holding`,
                            )
                        ).rows[0].instant,
                        "2026-10-30 01:02:03.123456",
                    );
                    assert.deepEqual(
                        (
                            await target.query(
                                "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
                            )
                        ).rows,
                        migrations,
                    );
                    assert.equal(
                        (
                            await target.query(
                                `SELECT current_amount::text FROM stash.redbark_balance`,
                            )
                        ).rows[0].current_amount,
                        "123456789.123456789",
                    );
                    assert.deepEqual(
                        (
                            await target.query(
                                `SELECT content, sha512 FROM stash.merchant_logo`,
                            )
                        ).rows[0],
                        {
                            content: logo,
                            sha512: createHash("sha512")
                                .update(logo)
                                .digest("hex"),
                        },
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
                assert.equal(
                    (
                        await target.query(
                            'SELECT count(*)::int AS count FROM stash."user"',
                        )
                    ).rows[0].count,
                    0,
                );
            },
        );

        await t.test(
            "existing destination users and same-database copy are refused",
            async () => {
                await target.query("BEGIN");
                try {
                    await target.query(
                        `INSERT INTO stash."user"(id,email,username) VALUES ('existing','existing@example.invalid','existing')`,
                    );
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: AbortSignal.timeout(30_000),
                        }),
                        { code: "destination_not_empty" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        1,
                    );
                } finally {
                    await target.query("ROLLBACK");
                }
                await source.query("BEGIN");
                try {
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target: source,
                            signal: AbortSignal.timeout(30_000),
                        }),
                        { code: "same_database" },
                    );
                } finally {
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "a source view cannot replace an ordinary application table",
            async () => {
                await source.query("BEGIN");
                await target.query("BEGIN");
                try {
                    await source.query(
                        `ALTER TABLE stash.holding RENAME TO holding_hidden; CREATE VIEW stash.holding AS SELECT * FROM stash.holding_hidden`,
                    );
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: AbortSignal.timeout(30_000),
                        }),
                        { code: "schema_mismatch" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "foreign keys are revalidated and a failed copy restores target constraints",
            async () => {
                await source.query("BEGIN");
                await target.query("BEGIN");
                try {
                    await source.query(
                        `SET LOCAL session_replication_role='replica'; INSERT INTO stash.user_role("user",role) VALUES ('missing-owner','admin')`,
                    );
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: AbortSignal.timeout(30_000),
                        }),
                        { code: "invalid_data" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                    assert.equal(
                        (
                            await target.query(
                                `SELECT count(*)::int AS count FROM pg_constraint WHERE connamespace='stash'::regnamespace AND contype='f' AND NOT convalidated`,
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "polymorphic owner violations fail while historical archived asset links survive",
            async () => {
                await source.query("BEGIN");
                await target.query("BEGIN");
                try {
                    const asset = (
                        await source.query(
                            `INSERT INTO stash.other_asset("user",name,purchase_value,current_value) VALUES ('restore-b','Archived asset',10,15) RETURNING id`,
                        )
                    ).rows[0].id;
                    await source.query(
                        `INSERT INTO stash.asset_valuation("user",asset_id,kind,value,date) VALUES ('restore-b',$1,'other',15,'2026-10-30')`,
                        [asset],
                    );
                    await source.query(
                        `UPDATE stash.other_asset SET deleted_at=now() WHERE id=$1`,
                        [asset],
                    );
                    await reconstructRecoveryDataInTransaction({
                        source: reader,
                        target,
                        signal: AbortSignal.timeout(30_000),
                    });
                    assert.equal(
                        (
                            await target.query(
                                `SELECT "user" FROM stash.asset_valuation`,
                            )
                        ).rows[0].user,
                        "restore-b",
                    );
                    await target.query("ROLLBACK; BEGIN");
                    await source.query(
                        "SET LOCAL session_replication_role='replica'",
                    );
                    await source.query(
                        `UPDATE stash.asset_valuation SET "user"='restore-a' WHERE asset_id=$1`,
                        [asset],
                    );
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: AbortSignal.timeout(30_000),
                        }),
                        { code: "invalid_data" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "cancellation during a transform rolls back data and leaves no disabled triggers",
            async () => {
                await source.query("BEGIN READ ONLY");
                await target.query("BEGIN");
                const controller = new AbortController();
                try {
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: controller.signal,
                            transformRow: async (_table, row) => {
                                controller.abort();
                                return row;
                            },
                        }),
                        { code: "cancelled" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                    assert.equal(
                        (
                            await target.query(
                                `SELECT count(*)::int AS count FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='stash'::regnamespace AND t.tgenabled='D'`,
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "oversized source values are rejected before entering a driver result",
            async () => {
                await source.query("BEGIN");
                await target.query("BEGIN");
                try {
                    await source.query(
                        `UPDATE stash."user" SET image=repeat('x',17*1024*1024) WHERE id='restore-a'`,
                    );
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: AbortSignal.timeout(30_000),
                        }),
                        { code: "invalid_data" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "a staged restricted reader transfers data without importing its added functions",
            async () => {
                const directory = await mkdtemp(
                    join(tmpdir(), "stash-reconstruction-reader-"),
                );
                const sourceUrl = new URL(ownerUrl);
                sourceUrl.pathname = `/${names[0]}`;
                const env = {
                    ...process.env,
                    DATABASE_URL: sourceUrl.href,
                    MIGRATION_DATABASE_URL: sourceUrl.href,
                    DATABASE_SSL: "false",
                };
                let candidate:
                    | Awaited<ReturnType<typeof restoreRecoveryDatabase>>
                    | undefined;
                try {
                    await source.query(
                        `CREATE FUNCTION stash.untrusted_extra() RETURNS text LANGUAGE sql AS $$ SELECT 'do not transfer archived functions'::text $$`,
                    );
                    const input = join(directory, "database.dump");
                    await dumpDatabase({
                        output: input,
                        workingDirectory: directory,
                        env,
                    });
                    candidate = await restoreRecoveryDatabase({
                        input,
                        workingDirectory: directory,
                        env,
                        expectedMigrations: migrations,
                        signal: AbortSignal.timeout(30_000),
                    });
                    await target.query("BEGIN");
                    try {
                        await readRecoveryDatabase(
                            {
                                metadataPath: candidate.metadataPath,
                                env,
                                expectedMigrations: migrations,
                                signal: AbortSignal.timeout(30_000),
                            },
                            async (restricted) => {
                                await reconstructRecoveryDataInTransaction({
                                    source: restricted,
                                    target,
                                    signal: restricted.signal,
                                });
                            },
                        );
                        assert.equal(
                            (
                                await target.query(
                                    `SELECT to_regprocedure('stash.untrusted_extra()') AS function`,
                                )
                            ).rows[0].function,
                            null,
                        );
                        assert.equal(
                            (
                                await target.query(
                                    'SELECT count(*)::int AS count FROM stash."user"',
                                )
                            ).rows[0].count,
                            2,
                        );
                    } finally {
                        await target.query("ROLLBACK");
                    }
                } finally {
                    await candidate?.dispose();
                    await source.query(
                        "DROP FUNCTION IF EXISTS stash.untrusted_extra()",
                    );
                    await rm(directory, { recursive: true, force: true });
                }
            },
        );
        await t.test(
            "caller transactions are mandatory and source cancellation also stops target work",
            async () => {
                await assert.rejects(
                    reconstructRecoveryDataInTransaction({
                        source: reader,
                        target,
                        signal: AbortSignal.timeout(30_000),
                    }),
                    { code: "transaction_required" },
                );
                const sourceLifetime = new AbortController();
                await source.query("BEGIN READ ONLY");
                await target.query("BEGIN");
                try {
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: {
                                ...reader,
                                signal: sourceLifetime.signal,
                            },
                            target,
                            signal: AbortSignal.timeout(30_000),
                            transformRow: async (_table, row) => {
                                sourceLifetime.abort();
                                return row;
                            },
                        }),
                        { code: "cancelled" },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );

        await t.test(
            "trusted row transformations preserve the fixed column list and sanitize failures",
            async () => {
                await source.query("BEGIN READ ONLY");
                await target.query("BEGIN");
                try {
                    await reconstructRecoveryDataInTransaction({
                        source: reader,
                        target,
                        signal: AbortSignal.timeout(30_000),
                        transformRow: async (table, row) =>
                            table === "instance_config"
                                ? {
                                      ...row,
                                      instance_name: "Rekey callback fixture",
                                  }
                                : row,
                    });
                    assert.equal(
                        (
                            await target.query(
                                "SELECT instance_name FROM stash.instance_config",
                            )
                        ).rows[0].instance_name,
                        "Rekey callback fixture",
                    );
                    await target.query("ROLLBACK; BEGIN");
                    await assert.rejects(
                        reconstructRecoveryDataInTransaction({
                            source: reader,
                            target,
                            signal: AbortSignal.timeout(30_000),
                            transformRow: async () => {
                                throw new Error(
                                    "postgres://secret-password@private",
                                );
                            },
                        }),
                        {
                            code: "invalid_data",
                            message:
                                "Recovery data reconstruction failed (invalid_data)",
                        },
                    );
                    assert.equal(
                        (
                            await target.query(
                                'SELECT count(*)::int AS count FROM stash."user"',
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );
        await t.test(
            "copies 10,000 synthetic bank transactions with measured throughput",
            async (benchmark) => {
                await source.query(
                    `INSERT INTO stash.redbark_transaction(user_redbark_id,account_id,remote_id,payload,observed_at,changed_at)
                 SELECT $1,$2,'benchmark-'||n,pg_catalog.jsonb_build_object(
                     'date','2026-10-30','status','posted','description','Synthetic grocery purchase '||n,
                     'amount',pg_catalog.jsonb_build_object('amount',-(n::numeric/100),'currency','AUD'),
                     'merchant_name','Synthetic merchant','merchant_category_code','5411',
                     'reference','fixture-'||n,'extended_description',repeat('Synthetic statement detail. ',20)
                 ),now(),now() FROM pg_catalog.generate_series(1,10000) n`,
                    [connection, account],
                );
                // Category availability can change after a valid annotation was saved.
                await source.query(
                    `INSERT INTO stash.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at)
                 VALUES($1,'historical-category','{"name":"Historical category","archived":false}',now(),now())`,
                    [connection],
                );
                await source.query(
                    `INSERT INTO stash.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category)
                 SELECT 'restore-a',user_redbark_id,account_id,id,'Historical category'
                 FROM stash.redbark_transaction WHERE remote_id='benchmark-1'`,
                );
                await source.query(
                    `UPDATE stash.redbark_category SET payload=payload||'{"archived":true}'::jsonb WHERE remote_id='historical-category'`,
                );
                await source.query(
                    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
                );
                await target.query("BEGIN");
                let fetches = 0;
                const measuredReader: RecoveryDatabaseReader = {
                    ...reader,
                    query: (text, values) => {
                        if (text.startsWith("FETCH FORWARD")) fetches++;
                        return reader.query(text, values);
                    },
                };
                try {
                    const started = performance.now();
                    const copied = await reconstructRecoveryDataInTransaction({
                        source: measuredReader,
                        target,
                        signal: AbortSignal.timeout(120_000),
                    });
                    const elapsedMs = performance.now() - started;
                    assert.equal(
                        (
                            await target.query(
                                "SELECT count(*)::int AS count FROM stash.redbark_transaction",
                            )
                        ).rows[0].count,
                        10000,
                    );
                    assert.equal(
                        (
                            await target.query(
                                "SELECT sum(amount)::text AS total FROM stash.redbark_transaction",
                            )
                        ).rows[0].total,
                        "-500050.00000000000000000000",
                    );
                    assert.equal(
                        (
                            await target.query(
                                "SELECT category FROM stash.transaction_annotation",
                            )
                        ).rows[0].category,
                        "Historical category",
                    );
                    assert.equal(
                        (
                            await target.query(
                                "SELECT stash.stash_transaction_category_available('restore-a','Historical category') AS available",
                            )
                        ).rows[0].available,
                        false,
                    );
                    assert.equal(
                        (
                            await target.query(
                                "SELECT tgenabled FROM pg_catalog.pg_trigger WHERE tgname='transaction_annotation_category_check'",
                            )
                        ).rows[0].tgenabled,
                        "O",
                    );
                    benchmark.diagnostic(
                        JSON.stringify({
                            transactions: 10000,
                            totalRows: copied.rows,
                            bytes: copied.bytes,
                            fetches,
                            elapsedMs: Math.round(elapsedMs),
                            transactionsPerSecond: Math.round(
                                (10000 / elapsedMs) * 1000,
                            ),
                        }),
                    );
                } finally {
                    await target.query("ROLLBACK");
                    await source.query("ROLLBACK");
                }
            },
        );
    } finally {
        for (const client of clients) await client.end();
        for (const name of names)
            await owner.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await owner.end();
    }
});
