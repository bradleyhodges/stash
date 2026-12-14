import assert from "node:assert/strict";
import {
    createCipheriv,
    createHash,
    randomBytes,
    randomUUID,
} from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import pg from "pg";
import postgres from "postgres";

import { migrateInstanceConfig } from "../scripts/instance-config-migration.mjs";
import { migrateDatabase, migrationManifest } from "../scripts/migrations.mjs";

// Test-only keys, never read from or written into the configured user database.
process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.STASH_INTEGRATION_ENCRYPTION_KEY =
    randomBytes(32).toString("base64");

test("verified pre-formatting checksums normalize without replaying migrations; unknown hashes fail closed", async () => {
    await isolatedDatabase(async (database) => {
        const legacy = { through: "0026-merchant-logo-sha512.sql" };
        await migrateDatabase(database, legacy);
        await database.query(
            "UPDATE stash.instance_config SET country='AU', region='WA'",
        );
        const canonical = (await migrationManifest()).find(
            (entry) => entry.name === "0003-instance-config.sql",
        ).sha256;
        for (const checksum of [
            "fd46815044100045941afdf210cfa6d564e81d1f1be15f74afe9a38ec0031f89",
            "ce49192708b29b19ff767249ac24ac6068569dc9df37db7499bf92990a47acc9",
        ]) {
            await database.query(
                "UPDATE stash.schema_migration SET sha256=$1 WHERE name='0003-instance-config.sql'",
                [checksum],
            );
            await migrateDatabase(database, legacy);
            assert.equal(
                (
                    await database.query(
                        "SELECT sha256 FROM stash.schema_migration WHERE name='0003-instance-config.sql'",
                    )
                ).rows[0].sha256,
                canonical,
            );
            assert.deepEqual(
                (
                    await database.query(
                        "SELECT country,region FROM stash.instance_config",
                    )
                ).rows[0],
                { country: "AU", region: "WA" },
            );
        }
        await database.query(
            "UPDATE stash.schema_migration SET sha256=$1 WHERE name='0003-instance-config.sql'",
            ["0".repeat(64)],
        );
        await assert.rejects(
            migrateDatabase(database, legacy),
            /Migration checksum changed: 0003-instance-config.sql/,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT sha256 FROM stash.schema_migration WHERE name='0003-instance-config.sql'",
                )
            ).rows[0].sha256,
            "0".repeat(64),
        );
        const defaults = (
            await readFile(
                new URL(
                    "../drizzle/bootstrap/0002-instance-defaults.sql",
                    import.meta.url,
                ),
                "utf8",
            )
        ).replace(/\r\n/g, "\n");
        const crlf = createHash("sha256")
            .update(defaults.replace(/\n/g, "\r\n"))
            .digest("hex");
        await database.query(
            "UPDATE stash.schema_migration SET sha256=$2 WHERE name=$1",
            ["0003-instance-config.sql", canonical],
        );
        await database.query(
            "UPDATE stash.schema_migration SET sha256=$2 WHERE name=$1",
            ["0002-instance-defaults.sql", crlf],
        );
        // An unknown stamp must roll back even if the verified rows have already been backfilled.
        await database.query(
            "INSERT INTO stash.schema_migration(name,sha256) VALUES('9999-unknown.sql',repeat('0',64))",
        );
        await assert.rejects(migrateDatabase(database), { code: "23514" });
        assert.equal(
            (
                await database.query(
                    `SELECT EXISTS (
                    SELECT 1 FROM pg_catalog.pg_attribute
                    WHERE attrelid='stash.schema_migration'::regclass
                    AND attname='sha512' AND NOT attisdropped
                ) AS upgraded`,
                )
            ).rows[0].upgraded,
            false,
        );
        await database.query(
            "DELETE FROM stash.schema_migration WHERE name='9999-unknown.sql'",
        );
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
                )
            ).rows,
            await migrationManifest(),
        );
    });
});

test("trusted migration prefixes reconstruct an older schema before its upgrade", async () => {
    const manifest = await migrationManifest();
    assert.equal(manifest.length, 38);
    assert.equal(manifest[9].name, "0010-pro-product-key-secret.sql");
    assert.ok(manifest.every((entry) => /^[a-f0-9]{128}$/.test(entry.sha512)));
    assert.ok(
        manifest
            .slice(0, 26)
            .every((entry) => /^[a-f0-9]{64}$/.test(entry.sha256)),
    );
    assert.ok(manifest.slice(26).every((entry) => entry.sha256 === null));
    await isolatedDatabase(async (database) => {
        await assert.rejects(
            migrateDatabase(database, { through: "unknown.sql" }),
            /Unknown migration/,
        );
        assert.equal(
            (await database.query("SELECT to_regnamespace('stash') AS schema"))
                .rows[0].schema,
            null,
        );
        await migrateDatabase(database, { through: manifest[9].name });
        const applied = (
            await database.query(
                "SELECT name,sha256 FROM stash.schema_migration ORDER BY name",
            )
        ).rows;
        assert.deepEqual(
            applied,
            manifest.slice(0, 10).map(({ name, sha256 }) => ({ name, sha256 })),
        );
        const column = await database.query(
            "SELECT 1 FROM information_schema.columns WHERE table_schema='stash' AND table_name='instance_config' AND column_name='is_logo_contribution_enabled'",
        );
        assert.equal(column.rowCount, 0);
        await database.query(
            'INSERT INTO stash."user"(id,email,username) VALUES ($1,$2,$3)',
            ["prefix-owner", "prefix@example.invalid", "prefix-owner"],
        );
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
                )
            ).rows,
            manifest,
        );
        assert.equal(
            (await database.query('SELECT id FROM stash."user"')).rows[0].id,
            "prefix-owner",
        );
        await assert.rejects(
            migrateDatabase(database, { through: manifest[9].name }),
            /beyond the requested migration/,
        );
        await database.query(
            "UPDATE stash.schema_migration SET sha512=repeat('0',128) WHERE name=$1",
            [manifest[9].name],
        );
        await assert.rejects(
            migrateDatabase(database),
            /Migration checksum changed: 0010/,
        );
    });
});

test("restore both pre-merge matching histories and upgrade them without replaying installed SQL", async () => {
    const manifest = await migrationManifest();
    const shared = manifest.slice(0, 28).map(({ name }) => name);
    const bills = [
        "0029-bill-transfer-matching.sql",
        "0030-transaction-matching-job.sql",
    ];
    const merchants = [
        "0029-diagnostics.sql",
        "0030-redbark-transaction-aliases.sql",
        "0031-merchant-corrections.sql",
        "0032-community-merchant-services.sql",
    ];

    for (const branch of [bills, merchants])
        await isolatedDatabase(async (database) => {
            // Reject a fabricated gap before installing any schema
            await assert.rejects(
                migrateDatabase(database, { through: [...shared, branch[1]] }),
                /Unknown migration/,
            );

            const through = [...shared, ...branch];
            await migrateDatabase(database, { through });
            const ledger = await database.query(
                "SELECT name FROM stash.schema_migration ORDER BY name",
            );
            assert.deepEqual(
                ledger.rows.map(({ name }) => name),
                through,
            );

            await migrateDatabase(database);
            const upgraded = await database.query(
                "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
            );
            assert.deepEqual(upgraded.rows, manifest);
        });
});

test("the push digest upgrade keeps existing devices and fences old writers", async () => {
    await isolatedDatabase(async (database) => {
        const next = "0024-push-endpoint-sha512.sql";
        await migrateDatabase(database, {
            through: "0023-credential-cipher-upgrade.sql",
        });
        await database.query(`INSERT INTO stash."user"(id,email,username) VALUES
            ('push-alice','alice@example.invalid','push-alice'),
            ('push-bob','bob@example.invalid','push-bob')`);
        const endpoint = "https://web.push.apple.com/fixture";
        const hash = createHash("sha512").update(endpoint).digest("hex");
        const legacyHash = createHash("sha256").update(endpoint).digest("hex");
        const [{ id }] = (
            await database.query(
                `INSERT INTO stash.push_subscription ("user",endpoint_hash,subscription,label)
                VALUES ('push-alice',$1,'legacy-fixture','Legacy device') RETURNING id`,
                [legacyHash],
            )
        ).rows;

        await migrateDatabase(database, { through: next });
        await database.query(
            "UPDATE stash.push_subscription SET last_used_at=now() WHERE id=$1",
            [id],
        );

        const url = new URL(process.env.DATABASE_URL);
        url.pathname = `/${(await database.query("SELECT current_database() AS name")).rows[0].name}`;
        const sql = postgres(url.toString());
        try {
            const { userInTransaction } = await import(
                "../../notifications/repository/settings.ts"
            );
            const { enqueueInTransaction } = await import(
                "../../notifications/repository/delivery.ts"
            );
            await sql.begin(async (transaction) => {
                await transaction`SET LOCAL ROLE stash_app`;
                await enqueueInTransaction(transaction, {
                    user: "push-alice",
                    channel: "push",
                    event: "bill_due",
                    key: "fixture-legacy-device",
                    payload: {
                        title: "Planned payments",
                        body: "Review in Stash",
                        path: "/bills",
                    },
                    device: id,
                });
            });
            const change = {
                action: "subscribe",
                hash,
                legacyHash,
                label: "Browser",
                subscription: "fixture",
            };
            const subscribe = (user) =>
                sql.begin(async (transaction) => {
                    await transaction`SET LOCAL ROLE stash_app`;
                    await userInTransaction(transaction, user, change);
                });
            await assert.rejects(subscribe("push-bob"), /another account/);
            await subscribe("push-alice");
            await assert.rejects(
                sql.begin(async (transaction) => {
                    await transaction`SET LOCAL ROLE stash_app`;
                    await transaction`INSERT INTO stash.push_subscription ("user",endpoint_hash,subscription,label)
                    VALUES ('push-bob',${legacyHash},'old-writer','Duplicate device')`;
                }),
                { code: "23514" },
            );
            assert.equal(
                (
                    await database.query(
                        "SELECT name FROM stash.schema_migration ORDER BY name DESC LIMIT 1",
                    )
                ).rows[0].name,
                next,
            );
            assert.deepEqual(
                (
                    await database.query(
                        'SELECT id, "user", endpoint_hash FROM stash.push_subscription',
                    )
                ).rows,
                [{ id, user: "push-alice", endpoint_hash: hash }],
            );
            assert.deepEqual(
                (
                    await database.query(
                        "SELECT device_id FROM stash.notification_delivery",
                    )
                ).rows,
                [{ device_id: id }],
            );
        } finally {
            await sql.end();
        }
    });
});

test("backup job outcome migration preserves history and accepts fixed upload reasons", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database, {
            through: "0024-push-endpoint-sha512.sql",
        });
        await database.query(`
            INSERT INTO stash.job_schedule (id, schedule, timezone, next_run_at)
            VALUES ('backups', '0 3 * * *', 'UTC', now());
            INSERT INTO stash.job_run (id, job_id, concurrency_group, trigger, status, finished_at, error_code)
            VALUES ('legacy', 'backups', 'backups', 'manual', 'partial', now(), 'provider_unavailable');
        `);

        await migrateDatabase(database);
        const addReason = (reason) =>
            database.query(
                `INSERT INTO stash.job_run (id, job_id, concurrency_group, trigger, status, finished_at, error_code)
                 VALUES ($1, 'backups', 'backups', 'manual', 'partial', now(), $1)`,
                [reason],
            );
        await addReason("remote_archive_too_large");
        await addReason("remote_encryption_required");
        await addReason("pro_tls_failed");
        await assert.rejects(addReason("untrusted-provider-text"), {
            code: "23514",
        });
        assert.deepEqual(
            (
                await database.query(
                    "SELECT error_code FROM stash.job_run ORDER BY id",
                )
            ).rows.map((row) => row.error_code),
            [
                "provider_unavailable",
                "pro_tls_failed",
                "remote_archive_too_large",
                "remote_encryption_required",
            ],
        );
    });
});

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
        assert.deepEqual(
            (
                await database.query(
                    "SELECT name FROM stash.schema_migration ORDER BY name",
                )
            ).rows.map((row) => row.name),
            [
                "0001-local-postgres.sql",
                "0002-instance-defaults.sql",
                "0003-instance-config.sql",
                "0004-integration-enablement.sql",
                "0005-display-formats.sql",
                "0006-holiday-location.sql",
                "0007-recurrence-exceptions.sql",
                "0008-whats-new.sql",
                "0009-internal-jobs.sql",
                "0010-pro-product-key-secret.sql",
                "0011-logo-contributions.sql",
                "0012-pro-market-data.sql",
                "0013-pro-issue-notifications.sql",
                "0014-recovery-commit.sql",
                "0015-auth-restore-epoch.sql",
                "0016-plan-currencies.sql",
                "0017-pro-property-valuations.sql",
                "0018-financial-calendar.sql",
                "0019-redbark-request-gates.sql",
                "0020-property-valuation-cooldown.sql",
                "0021-transaction-annotation-budget-owner.sql",
                "0022-stripe-credential-envelope.sql",
                "0023-credential-cipher-upgrade.sql",
                "0024-push-endpoint-sha512.sql",
                "0025-backup-job-outcomes.sql",
                "0026-merchant-logo-sha512.sql",
                "0027-migration-ledger-sha512.sql",
                "0028-pro-backup-tls-outcome.sql",
                "0029-bill-transfer-matching.sql",
                "0029-diagnostics.sql",
                "0030-redbark-transaction-aliases.sql",
                "0030-transaction-matching-job.sql",
                "0031-merchant-corrections.sql",
                "0032-community-merchant-services.sql",
                "0033-categories.sql",
                "0034-merchant-contributions-setting.sql",
                "0035-redbark-corrections.sql",
                "0036-category-labels.sql",
            ],
        );
        const budgetReference = await database.query(`
            SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
            WHERE conrelid='stash.transaction_annotation'::regclass
            AND conname='transaction_annotation_budget_id_fkey'
        `);
        assert.equal(
            budgetReference.rows[0]?.definition,
            'FOREIGN KEY ("user", budget_id) REFERENCES stash.budget("user", id) ON DELETE SET NULL (budget_id)',
        );
        assert.deepEqual(
            (
                await database.query(
                    "SELECT country, region, is_automatic_issue_reporting_enabled, is_anonymous_telemetry_enabled, merchant_contributions_enabled FROM stash.instance_config",
                )
            ).rows[0],
            {
                country: "",
                region: "",
                is_automatic_issue_reporting_enabled: true,
                is_anonymous_telemetry_enabled: true,
                merchant_contributions_enabled: true,
            },
        );
        assert.equal(
            (
                await database.query(
                    "SELECT is_logo_contribution_enabled FROM stash.instance_config",
                )
            ).rows[0].is_logo_contribution_enabled,
            true,
        );
        await database.query(
            "UPDATE stash.instance_config SET is_logo_contribution_enabled=false",
        );
        await migrateDatabase(database);
        assert.equal(
            (
                await database.query(
                    "SELECT is_logo_contribution_enabled FROM stash.instance_config",
                )
            ).rows[0].is_logo_contribution_enabled,
            false,
        );
        await assert.rejects(
            database.query("UPDATE stash.instance_config SET region='WA'"),
            { code: "23514" },
        );
        assert.deepEqual(
            (
                await database.query(`SELECT
            is_stash_api_enabled, is_redbark_api_enabled,
            is_coinmarketcap_api_enabled, is_brandfetch_api_enabled,
            is_goldapi_api_enabled, is_openai_api_enabled, is_stripe_api_enabled
            FROM stash.instance_config`)
            ).rows[0],
            {
                is_stash_api_enabled: false,
                is_redbark_api_enabled: true,
                is_coinmarketcap_api_enabled: false,
                is_brandfetch_api_enabled: false,
                is_goldapi_api_enabled: false,
                is_openai_api_enabled: false,
                is_stripe_api_enabled: false,
            },
        );
        await assert.rejects(
            database.query(
                "UPDATE stash.instance_config SET is_redbark_api_enabled=false",
            ),
            { code: "23514" },
        );
        await assert.rejects(
            database.query(
                "UPDATE stash.instance_config SET is_redbark_api_enabled=null",
            ),
            { code: "23502" },
        );
        const seed = (
            await readFile(
                new URL(
                    "../drizzle/bootstrap/0002-instance-defaults.sql",
                    import.meta.url,
                ),
                "utf8",
            )
        ).replace(/\r\n/g, "\n");
        assert.equal(
            (
                await database.query(
                    "SELECT sha512 FROM stash.schema_migration WHERE name='0002-instance-defaults.sql'",
                )
            ).rows[0].sha512,
            createHash("sha512").update(seed).digest("hex"),
        );
        assert.equal(
            (
                await database.query(
                    "SELECT count(*)::int count FROM stash.instance_config WHERE singleton",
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
            30,
        );
        const functions =
            await database.query(`SELECT count(*)::int count FROM pg_proc
            WHERE pronamespace='stash'::regnamespace AND prosrc LIKE '%public.%'`);
        assert.equal(functions.rows[0].count, 0);
        const retired = await database.query(`SELECT
            to_regclass('stash.application_settings') AS application,
            to_regclass('stash.instance_settings') AS currency,
            to_regprocedure('stash.application_admin_command(text,text,jsonb)') AS command`);
        assert.deepEqual(retired.rows[0], {
            application: null,
            currency: null,
            command: null,
        });
        const references =
            await database.query(`SELECT count(*)::int count FROM pg_proc
            WHERE pronamespace='stash'::regnamespace AND
            (prosrc LIKE '%application_settings%' OR prosrc LIKE '%instance_settings%' OR prosrc LIKE '%stash:v1:%')`);
        assert.equal(references.rows[0].count, 0);
        await assert.rejects(
            database.query(
                "INSERT INTO stash.instance_config(singleton) VALUES(false)",
            ),
            { code: "23514" },
        );
        const ids = await database.query("SELECT stash.generate_ulid() AS id");
        assert.match(ids.rows[0].id, /^[0-9A-HJKMNP-TV-Z]{26}$/);
        await database.query("BEGIN");
        await database.query("SET LOCAL ROLE stash_app");
        assert.equal(
            (
                await database.query(
                    "SELECT currency FROM stash.instance_config WHERE singleton",
                )
            ).rows[0].currency,
            "AUD",
        );
        await database.query(
            "UPDATE stash.instance_config SET instance_name='Runtime grant verified' WHERE singleton",
        );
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
            "UPDATE stash.schema_migration SET sha512=repeat('0',128) WHERE name='0002-instance-defaults.sql'",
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

test("financial calendar migration preserves preferences and constrains annual dates", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database, {
            through: "0017-pro-property-valuations.sql",
        });
        const owner = randomUUID();
        await database.query(
            'INSERT INTO stash."user" (id,email,username) VALUES ($1,$2,$1)',
            [owner, `${owner}@example.invalid`],
        );
        await database.query(
            'INSERT INTO stash.user_preferences ("user",start_of_week) VALUES ($1,1) ON CONFLICT ("user") DO UPDATE SET start_of_week=1',
            [owner],
        );

        await migrateDatabase(database);
        const read = async () =>
            (
                await database.query(
                    'SELECT financial_year_start_month,financial_year_start_day,financial_calendar_timezone,start_of_week FROM stash.user_preferences WHERE "user"=$1',
                    [owner],
                )
            ).rows[0];
        assert.deepEqual(await read(), {
            financial_year_start_month: 7,
            financial_year_start_day: 1,
            financial_calendar_timezone: null,
            start_of_week: 1,
        });
        for (const [month, day] of [
            [0, 1],
            [13, 1],
            [2, 29],
            [4, 31],
            [7, 0],
        ]) {
            await assert.rejects(
                database.query(
                    'UPDATE stash.user_preferences SET financial_year_start_month=$2,financial_year_start_day=$3 WHERE "user"=$1',
                    [owner, month, day],
                ),
                { code: "23514" },
            );
        }
        await database.query(
            'UPDATE stash.user_preferences SET financial_year_start_month=4,financial_year_start_day=6,financial_calendar_timezone=$2 WHERE "user"=$1',
            [owner, "Europe/London"],
        );
        await migrateDatabase(database);
        assert.deepEqual(await read(), {
            financial_year_start_month: 4,
            financial_year_start_day: 6,
            financial_calendar_timezone: "Europe/London",
            start_of_week: 1,
        });
    });
});

test("category upgrade unifies labels, owner defaults, rules and budget order", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database, {
            through: "0032-community-merchant-services.sql",
        });
        await database.query(`
            INSERT INTO stash."user"(id, email, username) VALUES ('owner','owner@example.invalid','owner');
            INSERT INTO stash.user_redbark("user",remote_id) VALUES ('owner','source');
            INSERT INTO stash.redbark_category (user_redbark_id,remote_id,payload,observed_at,changed_at)
                SELECT id,'grp_food','{"name":"Food","parent":null}',now(),now() FROM stash.user_redbark;
            INSERT INTO stash.redbark_category (user_redbark_id,remote_id,parent_id,payload,observed_at,changed_at)
                SELECT user_redbark_id,'cat_food',id,'{"name":"🛒  GROCERIES ","parent":"grp_food"}',now(),now()
                FROM stash.redbark_category WHERE remote_id='grp_food';
            INSERT INTO stash.redbark_category (user_redbark_id,remote_id,payload,observed_at,changed_at)
                SELECT id,'standalone','{"name":"Standalone","parent":null}',now(),now() FROM stash.user_redbark;
            INSERT INTO stash.budget_assignment ("user",source_key,category) VALUES
                ('owner','budget:accent','Café'),('owner','budget:plain','Caf');
            INSERT INTO stash.transaction_rule ("user",name,pattern,category)
                VALUES ('owner','Shopping','shop','🛒  GROCERIES ');
            INSERT INTO stash.budget_assignment ("user",source_key,category) VALUES
                ('owner','budget:first','Hobbies'),('owner','liability:second','Loan repayments'),
                ('owner','budget:third','Local only'),('owner','budget:last','🛒  GROCERIES ');
            UPDATE stash.budget_editor_state SET category_order =
                array['Hobbies','🛒  GROCERIES ','Groceries','Loan repayments','Retired'] WHERE "user"='owner';
        `);
        await migrateDatabase(database);
        await database.query(
            `INSERT INTO stash."user"(id,email,username) VALUES ('other','other@example.invalid','other')`,
        );

        // Seed without a connection and preserve the older owner's extra assignment.
        const names = async (user) =>
            (
                await database.query(
                    "SELECT name FROM stash.stash_transaction_category_names($1) AS c(name) ORDER BY name",
                    [user],
                )
            ).rows.map((row) => row.name);
        assert.deepEqual(await names("other"), [
            "Bank Fees",
            "Business",
            "Car",
            "Debt Payments",
            "Donations",
            "Eating Out",
            "Education & Childcare",
            "Entertainment",
            "Everything Else",
            "Getting Around",
            "Government & Tax",
            "Groceries",
            "Hobbies & Side Projects",
            "Home & Garden",
            "Insurance",
            "Interest on Debt",
            "Internet & Phone",
            "Medical",
            "Other Income",
            "Personal Care",
            "Pets",
            "Rent & Mortgage",
            "Rental income",
            "Salary",
            "Shopping",
            "Subscriptions",
            "Transfers",
            "Travel",
            "Treats and wants",
            "Utilities",
        ]);
        assert.equal((await names("owner")).length, 34);
        assert.ok((await names("owner")).includes("Standalone"));
        assert.deepEqual(
            (
                await database.query(
                    `SELECT category FROM stash.budget_assignment WHERE source_key IN ('budget:accent','budget:plain') ORDER BY source_key`,
                )
            ).rows.map((row) => row.category),
            ["Café", "Caf"],
        );
        assert.equal(
            (
                await database.query(
                    `SELECT stash.category_key('  CAFÉ  ') = stash.category_key('Cafe\u0301') AS same`,
                )
            ).rows[0].same,
            true,
        );
        assert.ok((await names("owner")).includes("Local only"));
        assert.equal(
            (
                await database.query(
                    "SELECT category FROM stash.transaction_rule",
                )
            ).rows[0].category,
            "Groceries",
        );
        assert.deepEqual(
            (
                await database.query(
                    "SELECT category_order FROM stash.budget_editor_state",
                )
            ).rows[0].category_order,
            ["Hobbies & Side Projects", "Groceries", "Debt Payments"],
        );

        // Replaying the remote key cannot undo an owner's deliberate rename.
        await database.query(`
            UPDATE stash.category SET name='Produce', customised=true WHERE "user"='owner' AND name='Groceries';
            UPDATE stash.redbark_category SET payload=payload WHERE remote_id='cat_food';
            INSERT INTO stash.transaction_rule ("user",name,pattern,category)
                VALUES ('owner','Custom','custom','Local only'), ('other','Budget','budget','Business');
        `);
        assert.ok(!(await names("owner")).includes("Groceries"));
        assert.ok((await names("other")).includes("Groceries"));
        assert.equal(
            (
                await database.query(
                    `SELECT category FROM stash.transaction_rule WHERE name='Shopping'`,
                )
            ).rows[0].category,
            "Produce",
        );
        assert.equal(
            (
                await database.query(
                    `SELECT category FROM stash.budget_assignment WHERE source_key='budget:last'`,
                )
            ).rows[0].category,
            "Produce",
        );
        await assert.rejects(
            database.query(`INSERT INTO stash.transaction_rule ("user",name,pattern,category)
            VALUES ('other','Foreign','foreign','Local only')`),
            { code: "23514" },
        );
    });
});

async function isolatedDatabase(run) {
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
        await run(database);
    } finally {
        await database?.end();
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
}

test("plan currencies preserve legacy AUD amounts and isolate saved assumptions and savings choices", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database, {
            through: "0015-auth-restore-epoch.sql",
        });
        const user = "currency-owner";
        await database.query(
            'INSERT INTO stash."user"(id,email,username) VALUES ($1,$2,$1)',
            [user, "currencies@example.invalid"],
        );
        await database.query("UPDATE stash.instance_config SET currency='USD'");
        await database.query(
            `INSERT INTO stash.wealth_planning
            ("user",annual_income,annual_expenses,current_age,retirement_age,expected_return,inflation,withdrawal_rate,include_super)
            VALUES ($1,100,25,30,60,7,2.5,4,false)`,
            [user],
        );
        await database.query(
            `INSERT INTO stash.budget_allocation ("user",name,preset,mode,amount)
            VALUES ($1,'Cash savings','cash_savings','fixed',35),($1,'Remaining','custom','remainder',0)`,
            [user],
        );

        // Reconstructing and upgrading an older backup must retain its AUD meaning.
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    'SELECT currency,annual_income FROM stash.wealth_planning WHERE "user"=$1',
                    [user],
                )
            ).rows,
            [{ currency: "AUD", annual_income: "100.00" }],
        );
        assert.deepEqual(
            (
                await database.query(
                    'SELECT DISTINCT currency FROM stash.budget_allocation WHERE "user"=$1',
                    [user],
                )
            ).rows,
            [{ currency: "AUD" }],
        );
        for (const [currency, income] of [
            ["NZD", 200],
            ["USD", 300],
        ]) {
            await database.query(
                `INSERT INTO stash.wealth_planning
                ("user",currency,annual_income,annual_expenses,current_age,retirement_age,expected_return,inflation,withdrawal_rate,include_super)
                VALUES ($1,$2,$3,25,30,60,7,2.5,4,false)`,
                [user, currency, income],
            );
            await database.query(
                `INSERT INTO stash.budget_allocation ("user",currency,name,preset,mode,amount)
                VALUES ($1,$2,'Cash savings','cash_savings','fixed',50),($1,$2,'Remaining','custom','remainder',0)`,
                [user, currency],
            );
        }
        await assert.rejects(
            database.query(
                `INSERT INTO stash.budget_allocation ("user",currency,name,preset,mode,amount)
            VALUES ($1,'NZD','Duplicate preset','cash_savings','fixed',1)`,
                [user],
            ),
            { code: "23505" },
        );
        await assert.rejects(
            database.query(
                `INSERT INTO stash.budget_allocation ("user",currency,name,preset,mode,amount)
            VALUES ($1,'USD','Duplicate remainder','custom','remainder',0)`,
                [user],
            ),
            { code: "23505" },
        );
        await assert.rejects(
            database.query(
                `UPDATE stash.wealth_planning SET currency='usd' WHERE "user"=$1 AND currency='USD'`,
                [user],
            ),
            { code: "23514" },
        );
        await assert.rejects(
            database.query(
                `UPDATE stash.wealth_planning SET currency='AUD' WHERE "user"=$1 AND currency='USD'`,
                [user],
            ),
            { code: "23505" },
        );

        // Existing SQL clients continue to update/read only their original AUD plan.
        await database.query("SELECT stash.wealth_command($1,$2::jsonb)", [
            user,
            JSON.stringify({
                requestId: randomUUID(),
                action: "planning.save",
                settings: {
                    annualIncome: 125,
                    annualExpenses: 25,
                    currentAge: 30,
                    retirementAge: 60,
                    expectedReturn: 7,
                    inflation: 2.5,
                    withdrawalRate: 4,
                    includeSuper: false,
                },
            }),
        ]);
        const state = (
            await database.query("SELECT stash.wealth_state($1) AS data", [
                user,
            ])
        ).rows[0].data;
        assert.equal(state.reportingCurrency, "AUD");
        assert.equal(state.planning.annualIncome, 125);
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    'SELECT currency,annual_income FROM stash.wealth_planning WHERE "user"=$1 ORDER BY currency',
                    [user],
                )
            ).rows,
            [
                { currency: "AUD", annual_income: "125.00" },
                { currency: "NZD", annual_income: "200.00" },
                { currency: "USD", annual_income: "300.00" },
            ],
        );
        const protection = await database.query(`SELECT c.relrowsecurity AS rls,
            has_table_privilege('stash_app',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS accessible
            FROM pg_class c WHERE c.oid IN ('stash.wealth_planning'::regclass,'stash.budget_allocation'::regclass)`);
        assert.ok(protection.rows.every((row) => row.rls && row.accessible));
    });
});

test("release-note migration and account-scoped dismissals survive reads and concurrent initialization", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database);
        // Recreate the pre-feature schema with accounts both with and without preferences.
        await database.query(
            "ALTER TABLE stash.user_preferences DROP COLUMN whats_new_last_seen_version",
        );
        await database.query(
            "DELETE FROM stash.schema_migration WHERE name='0008-whats-new.sql'",
        );
        await database.query(`INSERT INTO stash."user" (id,username,email,password) VALUES
            ('notes-existing','notes-existing','existing@example.invalid','fixture'),
            ('notes-missing','notes-missing','missing@example.invalid','fixture')`);
        await database.query(`INSERT INTO stash.user_preferences ("user",start_of_week) VALUES ('notes-existing',1)
            ON CONFLICT ("user") DO UPDATE SET start_of_week=1`);
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    'SELECT whats_new_last_seen_version AS version FROM stash.user_preferences ORDER BY "user"',
                )
            ).rows,
            [{ version: "legacy" }, { version: "legacy" }],
        );
        await database.query(`INSERT INTO stash."user" (id,username,email,password) VALUES
            ('notes-new','notes-new','new@example.invalid','fixture')`);
        const previousUrl = process.env.DATABASE_URL;
        const isolatedUrl = new URL(previousUrl);
        isolatedUrl.pathname = `/${database.connectionParameters.database}`;
        const { closeDatabase } = await import("../transaction.ts");
        const { readWhatsNewLastSeen, saveWhatsNewLastSeen } = await import(
            "../whats-new.ts"
        );
        await closeDatabase();
        process.env.DATABASE_URL = isolatedUrl.toString();
        try {
            assert.equal(
                await readWhatsNewLastSeen("notes-existing", "4.2.16"),
                "legacy",
            );
            assert.deepEqual(
                await Promise.all(
                    Array.from({ length: 4 }, () =>
                        readWhatsNewLastSeen("notes-new", "4.2.16"),
                    ),
                ),
                Array(4).fill("4.2.16"),
            );
            await saveWhatsNewLastSeen("notes-existing", "4.2.16");
            await saveWhatsNewLastSeen("notes-existing", "4.2.16");
            await migrateDatabase(database);
            assert.equal(
                await readWhatsNewLastSeen("notes-existing", "4.3.0"),
                "4.2.16",
            );
            assert.equal(
                await readWhatsNewLastSeen("notes-missing", "4.3.0"),
                "legacy",
            );
            assert.equal(
                await readWhatsNewLastSeen("notes-new", "4.3.0"),
                "4.2.16",
            );
            assert.equal(
                (
                    await database.query(
                        `SELECT start_of_week FROM stash.user_preferences WHERE "user"='notes-existing'`,
                    )
                ).rows[0].start_of_week,
                1,
            );
            await assert.rejects(
                saveWhatsNewLastSeen("nonexistent", "4.2.16"),
                { status: 401 },
            );
        } finally {
            await closeDatabase();
            process.env.DATABASE_URL = previousUrl;
        }
    });
});

async function legacyDatabase(database) {
    await database.query("BEGIN");
    await database.query(
        await readFile(
            new URL("../drizzle/bootstrap/schema.sql", import.meta.url),
            "utf8",
        ),
    );
    await database.query(`CREATE TABLE stash.schema_migration (
        name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    for (const name of [
        "0001-local-postgres.sql",
        "0002-instance-defaults.sql",
    ]) {
        const source = (
            await readFile(
                new URL(`../drizzle/bootstrap/${name}`, import.meta.url),
                "utf8",
            )
        ).replace(/\r\n/g, "\n");
        await database.query(source);
        await database.query(
            "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
            [name, createHash("sha256").update(source).digest("hex")],
        );
    }
    await database.query("COMMIT");
}

async function instanceConfigDatabase(database) {
    await legacyDatabase(database);
    const name = "0003-instance-config.sql";
    const source = (
        await readFile(
            new URL(`../drizzle/bootstrap/${name}`, import.meta.url),
            "utf8",
        )
    ).replace(/\r\n/g, "\n");
    const helper = (
        await readFile(
            new URL(
                "../scripts/instance-config-migration.mjs",
                import.meta.url,
            ),
            "utf8",
        )
    ).replace(/\r\n/g, "\n");
    const checksum = createHash("sha256")
        .update(`${source}\n${helper}`)
        .digest("hex");
    await database.query("BEGIN");
    await database.query(source);
    await migrateInstanceConfig(database);
    await database.query(
        "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
        [name, checksum],
    );
    await database.query("COMMIT");

    return checksum;
}

test("display format migration defaults safely and preserves later preferences", async () => {
    await isolatedDatabase(async (database) => {
        await instanceConfigDatabase(database);
        const priorName = "0004-integration-enablement.sql";
        const priorSource = (
            await readFile(
                new URL(`../drizzle/bootstrap/${priorName}`, import.meta.url),
                "utf8",
            )
        ).replace(/\r\n/g, "\n");
        const priorChecksum = createHash("sha256")
            .update(priorSource)
            .digest("hex");
        await database.query(priorSource);
        await database.query(
            "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
            [priorName, priorChecksum],
        );
        await database.query(
            "UPDATE stash.instance_config SET instance_name='Existing household',currency='NZD',version=11",
        );
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    "SELECT instance_name,currency,version,date_format,time_format FROM stash.instance_config",
                )
            ).rows[0],
            {
                instance_name: "Existing household",
                currency: "NZD",
                version: 11,
                date_format: "DD/MM/YYYY",
                time_format: "h:mm a",
            },
        );
        for (const [column, invalid] of [
            ["date_format", "YYYY-MM-DD"],
            ["time_format", "HH:mm:ss"],
        ]) {
            await assert.rejects(
                database.query(
                    `UPDATE stash.instance_config SET ${column}=$1`,
                    [invalid],
                ),
                { code: "23514" },
            );
            await assert.rejects(
                database.query(
                    `UPDATE stash.instance_config SET ${column}=null`,
                ),
                { code: "23502" },
            );
        }
        await database.query(
            "UPDATE stash.instance_config SET date_format='MM/DD/YYYY',time_format='HH:mm'",
        );
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    "SELECT date_format,time_format FROM stash.instance_config",
                )
            ).rows[0],
            { date_format: "MM/DD/YYYY", time_format: "HH:mm" },
        );
        assert.equal(
            (
                await database.query(
                    "SELECT sha256 FROM stash.schema_migration WHERE name=$1",
                    [priorName],
                )
            ).rows[0].sha256,
            priorChecksum,
        );
    });
});

test("integration switches preserve saved keys and remain unchanged on repeated migrations", async () => {
    await isolatedDatabase(async (database) => {
        const priorChecksum = await instanceConfigDatabase(database);
        const { encrypt } = await import("@repo/crypto");
        const keyColumns = [
            "stash_api_key",
            "coinmarketcap_api_key",
            "brandfetch_api_key",
            "goldapi_api_key",
            "openai_api_key",
        ];
        const envelopes = keyColumns.map((column) =>
            encrypt(
                JSON.stringify({
                    purpose: `instance-config:${column}`,
                    value: `fixture-${column}`,
                }),
            ),
        );
        await database.query(
            `UPDATE stash.instance_config SET version=7,${keyColumns.map((column, index) => `${column}=$${index + 1}`).join(",")}`,
            envelopes,
        );
        await database.query(`INSERT INTO stash."user"(id,username,email,password)
            VALUES ('disabled-stripe','disabled-stripe','disabled@example.invalid','fixture'),
                   ('empty-stripe','empty-stripe','empty@example.invalid','fixture')`);
        await database.query(
            `INSERT INTO stash.user_preferences("user",is_stripe_integration_enabled,stripe_api_key)
            VALUES ('disabled-stripe',false,$1),('empty-stripe',true,null)`,
            [
                encrypt(
                    JSON.stringify({
                        purpose: "stash:stripe:disabled-stripe",
                        value: "fixture-stripe",
                    }),
                ),
            ],
        );
        await migrateDatabase(database);
        const row = (
            await database.query("SELECT * FROM stash.instance_config")
        ).rows[0];
        assert.equal(row.version, 8);
        for (const [index, column] of keyColumns.entries()) {
            assert.equal(row[column], envelopes[index]);
            assert.equal(row[`is_${column.replace("_key", "")}_enabled`], true);
        }
        assert.equal(row.is_redbark_api_enabled, true);
        assert.equal(row.is_stripe_api_enabled, false);
        await database.query(
            "UPDATE stash.instance_config SET is_stash_api_enabled=false",
        );
        await migrateDatabase(database);
        const repeated = (
            await database.query(
                "SELECT version,is_stash_api_enabled FROM stash.instance_config",
            )
        ).rows[0];
        assert.deepEqual(repeated, { version: 8, is_stash_api_enabled: false });
        assert.equal(
            (
                await database.query(
                    "SELECT sha256 FROM stash.schema_migration WHERE name='0003-instance-config.sql'",
                )
            ).rows[0].sha256,
            priorChecksum,
        );
    });
});

test("Brandfetch client IDs and active Stripe credentials enable their integrations on upgrade", async () => {
    await isolatedDatabase(async (database) => {
        await instanceConfigDatabase(database);
        const { encrypt } = await import("@repo/crypto");
        await database.query(
            "UPDATE stash.instance_config SET brandfetch_client_id='fixture-client',stash_api_key=' ',coinmarketcap_api_key='',openai_api_key='   '",
        );
        await database.query(`INSERT INTO stash."user"(id,username,email,password)
            VALUES ('active-stripe','active-stripe','active@example.invalid','fixture')`);
        await database.query(
            `INSERT INTO stash.user_preferences("user",is_stripe_integration_enabled,stripe_api_key)
            VALUES ('active-stripe',true,$1)`,
            [
                encrypt(
                    JSON.stringify({
                        purpose: "stash:stripe:active-stripe",
                        value: "fixture-stripe",
                    }),
                ),
            ],
        );
        await database.query(`INSERT INTO stash.stripe_connection("user",remote_id,name,livemode)
            VALUES ('active-stripe','acct_fixture','Existing account',false)`);
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(`SELECT is_stash_api_enabled,is_coinmarketcap_api_enabled,
            is_brandfetch_api_enabled,is_goldapi_api_enabled,is_openai_api_enabled,is_stripe_api_enabled,version
            FROM stash.instance_config`)
            ).rows[0],
            {
                is_stash_api_enabled: false,
                is_coinmarketcap_api_enabled: false,
                is_brandfetch_api_enabled: true,
                is_goldapi_api_enabled: false,
                is_openai_api_enabled: false,
                is_stripe_api_enabled: true,
                version: 1,
            },
        );
    });
});

function legacyEnvelope(value, purpose, prefix = "v1:") {
    const nonce = randomBytes(12);
    const cipher = createCipheriv(
        "aes-256-gcm",
        Buffer.from(process.env.STASH_INTEGRATION_ENCRYPTION_KEY, "base64"),
        nonce,
    );
    cipher.setAAD(Buffer.from(purpose));
    const ciphertext = Buffer.concat([
        cipher.update(value, "utf8"),
        cipher.final(),
    ]);

    return (
        prefix +
        Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
            "base64",
        )
    );
}

/** Independently produce the versioned AES-GCM envelope written before the cipher upgrade. */
const versionOneCredential = (plaintext) => {
    const nonce = randomBytes(12);
    const cipher = createCipheriv(
        "aes-256-gcm",
        Buffer.from(process.env.STASH_ENCRYPTION_KEY, "hex"),
        nonce,
    );
    cipher.setAAD(Buffer.from("@repo/crypto:v1:aes-256-gcm"));
    const ciphertext = Buffer.concat([
        cipher.update(plaintext),
        cipher.final(),
    ]);

    return ["v1", nonce, cipher.getAuthTag(), ciphertext]
        .map((part) =>
            typeof part === "string" ? part : part.toString("base64url"),
        )
        .join(".");
};

const beforeCipherUpgrade = "0022-stripe-credential-envelope.sql";
const cipherUpgrade = "0023-credential-cipher-upgrade.sql";

test("upgrading an existing instance moves authenticated credentials to ChaCha without rewriting current envelopes", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database, { through: beforeCipherUpgrade });
        const { encrypt, decrypt } = await import("@repo/crypto");
        const user = "cipher-upgrade-owner";
        await database.query(
            'INSERT INTO stash."user"(id,email,username) VALUES ($1,$2,$1)',
            [user, "cipher-upgrade@example.invalid"],
        );

        const configColumns = [
            "stash_api_key",
            "redbark_api_key",
            "coinmarketcap_api_key",
            "brandfetch_api_key",
            "goldapi_api_key",
            "stash_pro_product_key",
            "notify_email_resend_api_key",
            "notify_sms_twilio_auth_token",
            "notify_webpush_vapid_private_key",
        ];
        const configText = configColumns.map((column) =>
            JSON.stringify({
                purpose: `instance-config:${column}`,
                value: `preserve ${column} ✓`,
            }),
        );
        const current = encrypt(
            JSON.stringify({
                purpose: "instance-config:openai_api_key",
                value: "current",
            }),
        );
        await database.query(
            `UPDATE stash.instance_config SET ${configColumns.map((column, index) => `${column}=$${index + 2}`).join(",")}, openai_api_key=$1, version=23`,
            [current, ...configText.map(versionOneCredential)],
        );
        const stripe = `{"purpose":"stash:stripe:${user}", "value":"rk_test_0123456789abcdefghijklmnop"}`;
        const discord = `{"purpose":"stash:notifications:discord:${user}", "value":"https://example.invalid/hook"}`;
        const push = JSON.stringify({
            purpose: `stash:notifications:push:${user}`,
            value: JSON.stringify({ endpoint: "https://example.invalid/push" }),
        });
        await database.query(
            'INSERT INTO stash.user_preferences("user",stripe_api_key) VALUES($1,$2)',
            [user, versionOneCredential(stripe)],
        );
        await database.query(
            'INSERT INTO stash.notification_preference("user",discord_webhook) VALUES($1,$2)',
            [user, versionOneCredential(discord)],
        );
        await database.query(
            `INSERT INTO stash.push_subscription ("user", endpoint_hash, subscription, label)
            SELECT $1, 'fixture-' || index, $2, 'Device' FROM generate_series(1,101) index`,
            [user, versionOneCredential(push)],
        );

        await migrateDatabase(database);
        const config = (
            await database.query("SELECT * FROM stash.instance_config")
        ).rows[0];
        assert.equal(config.openai_api_key, current);
        assert.equal(config.version, 23);
        for (const [index, column] of configColumns.entries()) {
            assert.equal(config[column].slice(0, 3), "v2.");
            assert.equal(decrypt(config[column]), configText[index]);
        }
        for (const [query, text, count] of [
            [
                "SELECT stripe_api_key AS value FROM stash.user_preferences",
                stripe,
                1,
            ],
            [
                "SELECT discord_webhook AS value FROM stash.notification_preference",
                discord,
                1,
            ],
            [
                "SELECT subscription AS value FROM stash.push_subscription",
                push,
                101,
            ],
        ]) {
            const { rows } = await database.query(query);
            assert.equal(rows.length, count);
            for (const { value } of rows) {
                assert.equal(value.slice(0, 3), "v2.");
                assert.equal(decrypt(value), text);
            }
        }
        await migrateDatabase(database);
        assert.deepEqual(
            (await database.query("SELECT * FROM stash.instance_config"))
                .rows[0],
            config,
        );
    });
});

test("a wrong-owner legacy credential aborts the cipher upgrade and leaves prior ciphertext intact", async () => {
    await isolatedDatabase(async (database) => {
        await migrateDatabase(database, { through: beforeCipherUpgrade });
        const valid = versionOneCredential(
            JSON.stringify({
                purpose: "instance-config:redbark_api_key",
                value: "provider-fixture",
            }),
        );
        const misplaced = versionOneCredential(
            JSON.stringify({
                purpose: "stash:notifications:discord:other-owner",
                value: "wrong-owner-fixture",
            }),
        );
        await database.query(
            'INSERT INTO stash."user"(id,email,username) VALUES ($1,$2,$1)',
            ["cipher-owner", "cipher-owner@example.invalid"],
        );
        await database.query(
            "UPDATE stash.instance_config SET redbark_api_key=$1",
            [valid],
        );
        await database.query(
            'INSERT INTO stash.notification_preference("user",discord_webhook) VALUES($1,$2)',
            ["cipher-owner", misplaced],
        );

        await assert.rejects(migrateDatabase(database), {
            message: "Stored credential could not be upgraded.",
        });
        assert.equal(
            (
                await database.query(
                    "SELECT redbark_api_key FROM stash.instance_config",
                )
            ).rows[0].redbark_api_key,
            valid,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT discord_webhook FROM stash.notification_preference",
                )
            ).rows[0].discord_webhook,
            misplaced,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT 1 FROM stash.schema_migration WHERE name=$1",
                    [cipherUpgrade],
                )
            ).rowCount,
            0,
        );
    });
});

async function assertSecret(envelope, purpose, value) {
    const { decrypt } = await import("@repo/crypto");
    assert.match(envelope, /^v[12]\./);
    assert.notEqual(envelope, value);
    assert.deepEqual(JSON.parse(decrypt(envelope)), { purpose, value });
}

const productKeyMigration = "0010-pro-product-key-secret.sql";
const productKeyPurpose = "instance-config:stash_pro_product_key";

async function beforeProductKeyNormalization(database, value) {
    await migrateDatabase(database);
    await database.query("DELETE FROM stash.schema_migration WHERE name=$1", [
        productKeyMigration,
    ]);
    await database.query(
        "UPDATE stash.instance_config SET stash_pro_product_key=$1,version=17",
        [value],
    );

    return (
        await database.query(
            "SELECT sha256 FROM stash.schema_migration WHERE name='0003-instance-config.sql'",
        )
    ).rows[0].sha256;
}

test("product key forward migration seals plaintext without changing historical checksums or effective environment precedence", async () => {
    await isolatedDatabase(async (database) => {
        const plaintext = "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY";
        const historicalChecksum = await beforeProductKeyNormalization(
            database,
            plaintext,
        );
        const previousOverride = process.env.STASH_STASH_PRO_PRODUCT_KEY;
        process.env.STASH_STASH_PRO_PRODUCT_KEY = "";
        try {
            await migrateDatabase(database);
        } finally {
            if (previousOverride === undefined)
                delete process.env.STASH_STASH_PRO_PRODUCT_KEY;
            else process.env.STASH_STASH_PRO_PRODUCT_KEY = previousOverride;
        }
        const row = (
            await database.query(
                "SELECT stash_pro_product_key,version FROM stash.instance_config",
            )
        ).rows[0];
        await assertSecret(
            row.stash_pro_product_key,
            productKeyPurpose,
            plaintext,
        );
        assert.equal(row.version, 17);
        await migrateDatabase(database);
        assert.deepEqual(
            (
                await database.query(
                    "SELECT stash_pro_product_key,version FROM stash.instance_config",
                )
            ).rows[0],
            row,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT sha256 FROM stash.schema_migration WHERE name='0003-instance-config.sql'",
                )
            ).rows[0].sha256,
            historicalChecksum,
        );
        const canonical = async (path) =>
            (await readFile(new URL(path, import.meta.url), "utf8")).replace(
                /\r\n/g,
                "\n",
            );
        const source = await canonical(
            `../drizzle/bootstrap/${productKeyMigration}`,
        );
        const helper = await canonical(
            "../scripts/pro-product-key-migration.mjs",
        );
        assert.equal(
            (
                await database.query(
                    "SELECT sha256 FROM stash.schema_migration WHERE name=$1",
                    [productKeyMigration],
                )
            ).rows[0].sha256,
            createHash("sha256").update(`${source}\n${helper}`).digest("hex"),
        );
    });
});

test("product key normalization preserves authenticated envelopes and empty storage without requiring a key for empty values", async () => {
    await isolatedDatabase(async (database) => {
        const { encrypt } = await import("@repo/crypto");
        const sealed = encrypt(
            JSON.stringify({
                purpose: productKeyPurpose,
                value: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
            }),
        );
        for (const value of [sealed, "", null]) {
            await beforeProductKeyNormalization(database, value);
            const encryptionKey = process.env.STASH_ENCRYPTION_KEY;
            try {
                if (!value) delete process.env.STASH_ENCRYPTION_KEY;
                await migrateDatabase(database);
            } finally {
                process.env.STASH_ENCRYPTION_KEY = encryptionKey;
            }
            assert.equal(
                (
                    await database.query(
                        "SELECT stash_pro_product_key FROM stash.instance_config",
                    )
                ).rows[0].stash_pro_product_key,
                value,
            );
        }
    });
});

test("product key normalization fails closed and rolls back for corrupt or foreign envelopes and missing encryption keys", async () => {
    await isolatedDatabase(async (database) => {
        const { encrypt } = await import("@repo/crypto");
        const tampered = encrypt(
            JSON.stringify({
                purpose: productKeyPurpose,
                value: "private-key",
            }),
        ).split(".");
        tampered[2] = Buffer.alloc(16).toString("base64url");
        for (const value of [
            "v1.invalid-envelope-do-not-log",
            "v2.unsupported-envelope",
            tampered.join("."),
            encrypt(
                JSON.stringify({
                    purpose: "instance-config:redbark_api_key",
                    value: "private-value",
                }),
            ),
            encrypt(JSON.stringify({ purpose: productKeyPurpose, value: 42 })),
            encrypt("null"),
        ]) {
            await beforeProductKeyNormalization(database, value);
            await assert.rejects(migrateDatabase(database), (error) => {
                assert.equal(
                    error.message,
                    "Saved Pro product key failed authentication",
                );
                assert.ok(!error.message.includes(value));

                return true;
            });
            assert.equal(
                (
                    await database.query(
                        "SELECT stash_pro_product_key FROM stash.instance_config",
                    )
                ).rows[0].stash_pro_product_key,
                value,
            );
            assert.equal(
                (
                    await database.query(
                        "SELECT count(*)::int count FROM stash.schema_migration WHERE name=$1",
                        [productKeyMigration],
                    )
                ).rows[0].count,
                0,
            );
            // Repair the fixture before asking the runner to create the next pre-upgrade snapshot.
            await database.query(
                "UPDATE stash.instance_config SET stash_pro_product_key=null",
            );
        }
        await beforeProductKeyNormalization(database, "private-plaintext");
        const encryptionKey = process.env.STASH_ENCRYPTION_KEY;
        try {
            delete process.env.STASH_ENCRYPTION_KEY;
            await assert.rejects(
                migrateDatabase(database),
                /Pro product key migration requires STASH_ENCRYPTION_KEY/,
            );
            assert.equal(
                (
                    await database.query(
                        "SELECT stash_pro_product_key FROM stash.instance_config",
                    )
                ).rows[0].stash_pro_product_key,
                "private-plaintext",
            );
        } finally {
            process.env.STASH_ENCRYPTION_KEY = encryptionKey;
        }
        await migrateDatabase(database);
        await assertSecret(
            (
                await database.query(
                    "SELECT stash_pro_product_key FROM stash.instance_config",
                )
            ).rows[0].stash_pro_product_key,
            productKeyPurpose,
            "private-plaintext",
        );
    });
});

test("legacy configuration, currency, notifications, and Stripe credentials are preserved with authenticated encryption", async () => {
    await isolatedDatabase(async (database) => {
        await legacyDatabase(database);
        await database.query(
            "UPDATE stash.instance_settings SET currency='NZD'",
        );
        await database.query(
            "UPDATE stash.application_settings SET version=7,config=$1,secrets=$2",
            [
                {
                    title: "Existing instance",
                    applicationUrl: "https://example.invalid",
                    timezone: "Pacific/Auckland",
                    digestDay: 12,
                    digestHour: 10,
                    emailEnabled: true,
                    emailFrom: "stash@example.invalid",
                },
                {
                    resendToken: legacyEnvelope(
                        "resend-fixture",
                        "stash:notifications:application:resendToken",
                    ),
                    twilioAuthToken: legacyEnvelope(
                        "twilio-fixture",
                        "stash:notifications:application:twilioAuthToken",
                    ),
                    vapidPrivateKey: legacyEnvelope(
                        "push-fixture",
                        "stash:notifications:application:vapidPrivateKey",
                    ),
                },
            ],
        );
        await database.query(`INSERT INTO stash."user"(id,username,email,password)
            VALUES ('upgrade-user','upgrade-user','upgrade@example.invalid','not-a-real-password')`);
        await database.query(
            'INSERT INTO stash.notification_preference("user",discord_webhook) VALUES($1,$2)',
            [
                "upgrade-user",
                legacyEnvelope(
                    "discord-fixture",
                    "stash:notifications:discord:upgrade-user",
                ),
            ],
        );
        await database.query(
            'INSERT INTO stash.push_subscription("user",endpoint_hash,subscription,label) VALUES($1,$2,$3,$4)',
            [
                "upgrade-user",
                "fixture-endpoint",
                legacyEnvelope(
                    "subscription-fixture",
                    "stash:notifications:push:upgrade-user",
                ),
                "Fixture device",
            ],
        );
        const stripe = "rk_test_0123456789abcdefghijklmnop";
        await database.query(
            'INSERT INTO stash.user_preferences("user",stripe_api_key,is_stripe_integration_enabled) VALUES($1,$2,true)',
            [
                "upgrade-user",
                legacyEnvelope(
                    stripe,
                    "stash:stripe:upgrade-user",
                    "stash:v1:",
                ),
            ],
        );
        await migrateDatabase(database);
        await migrateDatabase(database);
        const row = (
            await database.query("SELECT * FROM stash.instance_config")
        ).rows[0];
        assert.equal(row.currency, "NZD");
        assert.equal(row.instance_name, "Existing instance");
        assert.equal(row.timezone, "Pacific/Auckland");
        assert.equal(row.digest_day, "12");
        assert.equal(row.digest_hour, "10");
        assert.equal(row.is_digest_enabled, true);
        assert.equal(row.version, 8);
        assert.equal(row.is_stripe_api_enabled, true);
        await assertSecret(
            row.notify_email_resend_api_key,
            "instance-config:notify_email_resend_api_key",
            "resend-fixture",
        );
        await assertSecret(
            row.notify_sms_twilio_auth_token,
            "instance-config:notify_sms_twilio_auth_token",
            "twilio-fixture",
        );
        await assertSecret(
            row.notify_webpush_vapid_private_key,
            "instance-config:notify_webpush_vapid_private_key",
            "push-fixture",
        );
        await assertSecret(
            (
                await database.query(
                    "SELECT discord_webhook FROM stash.notification_preference",
                )
            ).rows[0].discord_webhook,
            "stash:notifications:discord:upgrade-user",
            "discord-fixture",
        );
        await assertSecret(
            (
                await database.query(
                    "SELECT subscription FROM stash.push_subscription",
                )
            ).rows[0].subscription,
            "stash:notifications:push:upgrade-user",
            "subscription-fixture",
        );
        await assertSecret(
            (
                await database.query(
                    "SELECT stripe_api_key FROM stash.user_preferences",
                )
            ).rows[0].stripe_api_key,
            "stash:stripe:upgrade-user",
            stripe,
        );
    });
});

test("existing flat settings win over legacy values and plaintext secrets become encrypted", async () => {
    await isolatedDatabase(async (database) => {
        await legacyDatabase(database);
        const migration = await readFile(
            new URL(
                "../drizzle/bootstrap/0003-instance-config.sql",
                import.meta.url,
            ),
            "utf8",
        );
        await database.query(
            migration.split("ALTER TABLE stash.instance_config")[0],
        );
        await database.query(`INSERT INTO stash.instance_config(singleton,currency,instance_name,instance_url,redbark_api_key,notify_email_resend_api_key,digest_hour)
            VALUES(true,'USD','Current instance','', 'flat-api-fixture','current-resend-fixture',0)`);
        await database.query(
            "UPDATE stash.instance_settings SET currency='NZD'",
        );
        await database.query(
            "UPDATE stash.application_settings SET config=$1,secrets=$2",
            [
                {
                    title: "Legacy instance",
                    applicationUrl: "https://old.example.invalid",
                    timezone: "UTC",
                    digestHour: 14,
                    emailEnabled: true,
                },
                {
                    resendToken: legacyEnvelope(
                        "old-resend-fixture",
                        "stash:notifications:application:resendToken",
                    ),
                },
            ],
        );
        await database.query(`INSERT INTO stash."user"(id,username,email,password)
            VALUES ('plaintext-user','plaintext-user','plaintext@example.invalid','not-a-real-password')`);
        const stripe = "rk_test_abcdefghijklmnop0123456789";
        await database.query(
            'INSERT INTO stash.user_preferences("user",stripe_api_key) VALUES($1,$2)',
            ["plaintext-user", stripe],
        );
        await migrateDatabase(database);
        const row = (
            await database.query("SELECT * FROM stash.instance_config")
        ).rows[0];
        assert.equal(row.currency, "USD");
        assert.equal(row.instance_name, "Current instance");
        assert.equal(row.instance_url, "");
        assert.equal(row.timezone, "UTC");
        assert.equal(row.digest_hour, "0");
        assert.equal(row.is_notify_email_provider_enabled, false);
        assert.equal(row.is_digest_enabled, false);
        await assertSecret(
            row.redbark_api_key,
            "instance-config:redbark_api_key",
            "flat-api-fixture",
        );
        await assertSecret(
            row.notify_email_resend_api_key,
            "instance-config:notify_email_resend_api_key",
            "current-resend-fixture",
        );
        await assertSecret(
            (
                await database.query(
                    "SELECT stripe_api_key FROM stash.user_preferences",
                )
            ).rows[0].stripe_api_key,
            "stash:stripe:plaintext-user",
            stripe,
        );
    });
});

test("missing legacy encryption key rolls back schema and credentials and allows retry", async () => {
    await isolatedDatabase(async (database) => {
        await legacyDatabase(database);
        const original = legacyEnvelope(
            "rollback-fixture",
            "stash:notifications:application:resendToken",
        );
        await database.query(
            "UPDATE stash.application_settings SET secrets=$1",
            [{ resendToken: original }],
        );
        const legacyKey = process.env.STASH_INTEGRATION_ENCRYPTION_KEY;
        try {
            delete process.env.STASH_INTEGRATION_ENCRYPTION_KEY;
            await assert.rejects(
                migrateDatabase(database),
                /require STASH_INTEGRATION_ENCRYPTION_KEY/,
            );
        } finally {
            process.env.STASH_INTEGRATION_ENCRYPTION_KEY = legacyKey;
        }
        assert.equal(
            (
                await database.query(
                    "SELECT to_regclass('stash.instance_config') AS relation",
                )
            ).rows[0].relation,
            null,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT secrets FROM stash.application_settings",
                )
            ).rows[0].secrets.resendToken,
            original,
        );
        assert.equal(
            (
                await database.query(
                    "SELECT count(*)::int count FROM stash.schema_migration WHERE name='0003-instance-config.sql'",
                )
            ).rows[0].count,
            0,
        );
        await migrateDatabase(database);
        await assertSecret(
            (
                await database.query(
                    "SELECT notify_email_resend_api_key FROM stash.instance_config",
                )
            ).rows[0].notify_email_resend_api_key,
            "instance-config:notify_email_resend_api_key",
            "rollback-fixture",
        );
    });
});
