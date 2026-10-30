import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import {
    assertRecoveryFirstRunInTransaction,
    finalizeRecoveryStateInTransaction,
} from "../../src/services/recovery/state.js";

/** Every write occurs in this uniquely named disposable database, never the configured application. */
const fixture = async (t: { after(fn: () => Promise<void>): void }) => {
    const configured =
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    assert.ok(configured);
    const owner = new pg.Client({ connectionString: configured });
    await owner.connect();
    const name = `stash_recovery_state_${randomBytes(10).toString("hex")}`;
    await owner.query(`CREATE DATABASE "${name}"`);
    const url = new URL(configured);
    url.pathname = `/${name}`;
    const clients: pg.Client[] = [];
    const connect = async () => {
        const client = new pg.Client({
            connectionString: url.href,
            statement_timeout: 5000,
            lock_timeout: 3000,
        });
        clients.push(client);
        await client.connect();
        return client;
    };
    t.after(async () => {
        await Promise.all(clients.map((client) => client.end()));
        await owner.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await owner.end();
    });
    const client = await connect();
    await migrateDatabase(client);
    return { client, connect };
};

test("first-run fence requires a transaction, serializes with bootstrap, and rechecks committed users", async (t) => {
    const f = await fixture(t);
    const signal = AbortSignal.timeout(20_000);
    await assert.rejects(
        assertRecoveryFirstRunInTransaction(f.client, signal),
        { code: "transaction_required" },
    );
    await f.client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await f.client.query('SELECT count(*) FROM stash."user"');
    await assert.rejects(
        assertRecoveryFirstRunInTransaction(f.client, signal),
        { code: "state_failed" },
    );
    await f.client.query("ROLLBACK");
    await f.client.query("BEGIN");
    await assertRecoveryFirstRunInTransaction(f.client, signal);
    const bootstrap = await f.connect();
    await bootstrap.query("BEGIN");
    let acquired = false;
    const blocked = bootstrap
        .query("SELECT pg_advisory_xact_lock(782341,2)")
        .then(() => {
            acquired = true;
        });
    await delay(40);
    assert.equal(acquired, false);
    await f.client.query(
        "INSERT INTO stash.\"user\"(id,email,username) VALUES('first','first@example.invalid','first')",
    );
    await f.client.query("COMMIT");
    await blocked;
    await assert.rejects(
        assertRecoveryFirstRunInTransaction(bootstrap, signal),
        { code: "configured" },
    );
    await bootstrap.query("ROLLBACK");
    await f.client.query('DELETE FROM stash."user"');
    await f.client.query(
        "UPDATE stash.instance_config SET is_setup_complete=true",
    );
    await f.client.query("BEGIN");
    await assert.rejects(
        assertRecoveryFirstRunInTransaction(f.client, signal),
        { code: "configured" },
    );
    await f.client.query("ROLLBACK");
});

test("restored operational state is finalized atomically without changing schedules, data or completed history", async (t) => {
    const { client } = await fixture(t);
    const signal = AbortSignal.timeout(20_000);
    await client.query(
        `INSERT INTO stash."user"(id,email,username) VALUES('restored','restored@example.invalid','restored')`,
    );
    await client.query(
        "INSERT INTO stash.user_role(\"user\",role) VALUES('restored','admin')",
    );
    await client.query(
        "UPDATE stash.instance_config SET is_setup_complete=false,version=21,instance_name='Restored home',redbark_api_key='preserve-key',stash_pro_product_key='old-product-key'",
    );
    await client.query(
        "INSERT INTO stash.wealth_goal(\"user\",name,currency,target_amount,saved_amount) VALUES('restored','Preserved goal','AUD',123456789.12345678,42.00000001)",
    );
    const financial = (await client.query("SELECT * FROM stash.wealth_goal"))
        .rows;
    await client.query(
        `INSERT INTO stash.session("sessionToken","userId",expires) VALUES('old-session','restored',now()+interval '1 day')`,
    );
    await client.query(
        "INSERT INTO stash.verification_token VALUES('restored','old-token',now()+interval '1 day')",
    );
    await client.query(
        "INSERT INTO stash.job_schedule(id,enabled,schedule,timezone,next_run_at) VALUES('restore-fixture',true,'0 3 * * *','Australia/Perth','2040-01-01')",
    );
    for (const status of ["queued", "running", "completed"]) {
        const run = (
            await client.query(
                "INSERT INTO stash.job_run(job_id,concurrency_group,trigger,status,finished_at,counts,lease_token,lease_expires_at) VALUES('restore-fixture',$1,'manual',$1,case when $1='completed' then '2020-01-01'::timestamptz end,'{\"succeeded\":7}',case when $1='running' then gen_random_uuid() end,case when $1='running' then now()+interval '1 hour' end) RETURNING id,lease_token",
                [status],
            )
        ).rows[0];
        if (status === "running")
            await client.query(
                "INSERT INTO stash.job_lease VALUES('running',$1,$2,$3,now()+interval '1 hour')",
                [run.id, randomUUID(), run.lease_token],
            );
        await client.query(
            "INSERT INTO stash.job_request VALUES('restored',$1,'run','restore-fixture',$2)",
            [randomUUID(), run.id],
        );
    }
    for (const status of [
        "pending",
        "sending",
        "accepted",
        "failed",
        "uncertain",
        "cancelled",
    ])
        await client.query(
            "INSERT INTO stash.notification_delivery(\"user\",channel,event,dedupe_key,payload,status,lease_token,lease_until) VALUES('restored','email','test',$1,'{}',$1,case when $1='sending' then gen_random_uuid() end,case when $1='sending' then now()+interval '1 hour' end)",
            [status],
        );
    await client.query(
        "UPDATE stash.notification_job SET status='running',processed=9",
    );
    const cycle = (
        await client.query(
            "INSERT INTO stash.redbark_consumer_cycle(source_account_id,scheduled_hour) VALUES('account-fixture',now()) RETURNING id",
        )
    ).rows[0].id;
    await client.query(
        "INSERT INTO stash.redbark_consumer_task(cycle_id,job_key,kind,spec,state,revision) VALUES($1,'pending-task','transaction','{}','{\"cursor\":\"saved\"}',3)",
        [cycle],
    );
    await client.query(
        "INSERT INTO stash.redbark_consumer_lease VALUES(true,$1,now()+interval '1 hour')",
        [randomUUID()],
    );
    await client.query(
        "INSERT INTO stash.stripe_connection(\"user\",remote_id,name,livemode,lease_token,lease_until,sync_cursor,sync_until) VALUES('restored','acct_fixture','Preserved',true,gen_random_uuid(),now()+interval '1 hour','cursor-kept',12)",
    );
    const merchant = (
        await client.query(
            "INSERT INTO stash.merchant(lookup_key,descriptor) VALUES('restore-merchant','Preserved merchant') RETURNING id",
        )
    ).rows[0].id;
    await client.query(
        "INSERT INTO stash.merchant_enrichment_job(merchant_id,state,owner,lease_until,attempts) VALUES($1,'processing',gen_random_uuid(),now()+interval '1 hour',4)",
        [merchant],
    );
    await client.query(
        "INSERT INTO stash.precious_metal_request(price_date,metal,currency) VALUES('2025-01-01','XAU','AUD')",
    );
    const schedule = (await client.query("SELECT * FROM stash.job_schedule"))
        .rows;
    const completed = (
        await client.query(
            "SELECT * FROM stash.job_run WHERE status='completed'",
        )
    ).rows;
    const configBefore = (
        await client.query("SELECT * FROM stash.instance_config")
    ).rows;
    await assert.rejects(finalizeRecoveryStateInTransaction(client, signal), {
        code: "transaction_required",
    });
    await client.query("BEGIN");
    await finalizeRecoveryStateInTransaction(client, signal);
    assert.equal(
        (await client.query("SELECT count(*)::int AS count FROM stash.session"))
            .rows[0].count,
        0,
    );
    await client.query("ROLLBACK");
    assert.equal(
        (await client.query("SELECT count(*)::int AS count FROM stash.session"))
            .rows[0].count,
        1,
    );
    assert.deepEqual(
        (await client.query("SELECT * FROM stash.instance_config")).rows,
        configBefore,
    );
    // A late statement failure must undo the earlier session/config/job changes even if the caller catches it.
    await client.query(
        "ALTER TABLE stash.precious_metal_request ADD CONSTRAINT state_fixture_failure CHECK(status<>'failed') NOT VALID",
    );
    await client.query("BEGIN");
    await assert.rejects(finalizeRecoveryStateInTransaction(client, signal), {
        code: "state_failed",
        message: "Recovery state operation failed (state_failed)",
    });
    assert.equal(
        (await client.query("SELECT count(*)::int AS count FROM stash.session"))
            .rows[0].count,
        1,
    );
    assert.deepEqual(
        (await client.query("SELECT * FROM stash.instance_config")).rows,
        configBefore,
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.job_run WHERE status IN ('queued','running')",
            )
        ).rows[0].count,
        2,
    );
    await client.query("COMMIT");
    await client.query(
        "ALTER TABLE stash.precious_metal_request DROP CONSTRAINT state_fixture_failure",
    );
    await client.query("BEGIN");
    await finalizeRecoveryStateInTransaction(client, signal);
    await client.query("COMMIT");
    const config = (await client.query("SELECT * FROM stash.instance_config"))
        .rows[0];
    assert.equal(config.is_setup_complete, true);
    assert.equal(config.version, 22);
    assert.equal(config.instance_name, "Restored home");
    assert.equal(config.redbark_api_key, "preserve-key");
    assert.equal(config.stash_pro_product_key, null);
    assert.deepEqual(
        (await client.query("SELECT * FROM stash.wealth_goal")).rows,
        financial,
    );
    assert.deepEqual(
        (await client.query("SELECT * FROM stash.job_schedule")).rows,
        schedule,
    );
    assert.deepEqual(
        (
            await client.query(
                "SELECT * FROM stash.job_run WHERE status='completed'",
            )
        ).rows,
        completed,
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.job_request",
            )
        ).rows[0].count,
        3,
    );
    assert.deepEqual(
        (
            await client.query(
                "SELECT status,error_code,lease_token,finished_at IS NOT NULL AS finished FROM stash.job_run WHERE status<>'completed' ORDER BY id",
            )
        ).rows,
        Array.from({ length: 2 }, () => ({
            status: "interrupted",
            error_code: "runtime_stopped",
            lease_token: null,
            finished: true,
        })),
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.job_lease",
            )
        ).rows[0].count,
        0,
    );
    const deliveries = (
        await client.query(
            "SELECT dedupe_key,status,error_code,lease_token FROM stash.notification_delivery ORDER BY dedupe_key",
        )
    ).rows;
    assert.equal(
        deliveries.find((row) => row.dedupe_key === "pending").status,
        "cancelled",
    );
    assert.equal(
        deliveries.find((row) => row.dedupe_key === "sending").status,
        "uncertain",
    );
    assert.equal(
        deliveries.find((row) => row.dedupe_key === "accepted").status,
        "accepted",
    );
    assert.ok(deliveries.every((row) => row.lease_token === null));
    assert.equal(
        (await client.query("SELECT status FROM stash.notification_job"))
            .rows[0].status,
        "failed",
    );
    assert.equal(
        (await client.query("SELECT status FROM stash.redbark_consumer_cycle"))
            .rows[0].status,
        "partial",
    );
    assert.deepEqual(
        (
            await client.query(
                "SELECT status,revision,state FROM stash.redbark_consumer_task",
            )
        ).rows[0],
        { status: "failed", revision: 4, state: { cursor: "saved" } },
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.redbark_consumer_lease",
            )
        ).rows[0].count,
        0,
    );
    assert.deepEqual(
        (
            await client.query(
                "SELECT lease_token,sync_cursor,disabled_at FROM stash.stripe_connection",
            )
        ).rows[0],
        { lease_token: null, sync_cursor: "cursor-kept", disabled_at: null },
    );
    assert.deepEqual(
        (
            await client.query(
                "SELECT state,owner,lease_until,attempts FROM stash.merchant_enrichment_job",
            )
        ).rows[0],
        { state: "pending", owner: null, lease_until: null, attempts: 4 },
    );
    assert.equal(
        (await client.query("SELECT status FROM stash.precious_metal_request"))
            .rows[0].status,
        "failed",
    );
    assert.equal(
        (
            await client.query(
                "SELECT count(*)::int AS count FROM stash.verification_token",
            )
        ).rows[0].count,
        0,
    );
});

test("missing restored administrator fails atomically and leaves the caller transaction usable", async (t) => {
    const { client } = await fixture(t);
    await client.query("BEGIN");
    await assert.rejects(
        finalizeRecoveryStateInTransaction(client, AbortSignal.timeout(5000)),
        { code: "administrator_required" },
    );
    assert.equal(
        (
            await client.query(
                "SELECT is_setup_complete FROM stash.instance_config",
            )
        ).rows[0].is_setup_complete,
        false,
    );
    await client.query("ROLLBACK");
});
