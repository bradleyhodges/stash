import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";

import pg from "pg";

test("Pro issue notifications use the durable queue, current administrators and explicit preferences", async (t) => {
    const originalUrl = process.env.DATABASE_URL;
    assert.ok(
        originalUrl,
        "DATABASE_URL is required for disposable database tests",
    );
    const original = { ...process.env };
    const admin = new pg.Client({ connectionString: original.DATABASE_URL });
    const name = `stash_pro_notice_test_${randomBytes(8).toString("hex")}`;
    let client: pg.Client | undefined;
    let closeDatabase: (() => Promise<void>) | undefined;
    await admin.connect();

    try {
        await admin.query(`CREATE DATABASE "${name}"`);
        const url = new URL(originalUrl);
        url.pathname = `/${name}`;
        client = new pg.Client({ connectionString: url.href });
        await client.connect();
        const { migrateDatabase } = await import(
            new URL(
                "../../../../packages/database/scripts/migrations.mjs",
                import.meta.url,
            ).href
        );
        await migrateDatabase(client);
        process.env.DATABASE_URL = url.href;
        process.env.STASH_ENCRYPTION_KEY = "a".repeat(64);
        process.env.STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED = "true";
        process.env.STASH_IS_NOTIFY_WEBPUSH_PROVIDER_ENABLED = "true";
        process.env.STASH_NOTIFY_EMAIL_SENDER_EMAIL = "stash@example.invalid";
        const transactions = await import("@repo/database/transaction");
        closeDatabase = transactions.closeDatabase;
        const { createProIssueReporter } = await import(
            "../../src/services/notifications/pro-issues.js"
        );
        const { deliverOne } = await import("@repo/notifications/worker");
        const { invalidateInstanceConfig } = await import(
            "@repo/database/instance-config"
        );
        const { preferencesSchema } = await import(
            "@repo/notifications/schemas"
        );
        const report = createProIssueReporter();
        const issue = {
            code: "license_revoked" as const,
            retryable: false,
            since: "2026-10-30T00:00:00Z",
        };
        const legacyKey = `pro-issue:v1:${createHash("sha256")
            .update(
                `stash-pro-issue:v1\0${issue.code}\0${new Date(issue.since).toISOString()}`,
            )
            .digest("hex")}`;
        const signal = () => AbortSignal.timeout(10_000);
        const sql = client;
        await sql.query(
            `INSERT INTO stash."user"(id,email,username) VALUES ('notice-a','a@example.invalid','notice-a'),('notice-b','b@example.invalid','notice-b'),('notice-user','user@example.invalid','notice-user')`,
        );
        await sql.query(
            `INSERT INTO stash.user_role("user",role) VALUES ('notice-a','admin'),('notice-b','admin'),('notice-user','user')`,
        );
        await sql.query(
            `INSERT INTO stash.notification_preference("user",config) VALUES ('notice-a',$1),('notice-b','{}'),('notice-user',$1)`,
            [JSON.stringify(preferencesSchema.parse({ email: ["pro_issue"] }))],
        );

        await t.test(
            "concurrent retries queue once only for opted-in admins with fixed copy",
            async () => {
                await Promise.all([
                    report(issue, signal()),
                    report(issue, signal()),
                ]);
                const rows = (
                    await sql.query(
                        `SELECT "user",event,payload,dedupe_key FROM stash.notification_delivery`,
                    )
                ).rows;
                assert.equal(rows.length, 1);
                assert.equal(rows[0].user, "notice-a");
                assert.equal(rows[0].event, "pro_issue");
                assert.match(
                    rows[0].dedupe_key,
                    /^pro-issue:v2:[a-f0-9]{128}$/,
                );
                assert.equal(rows[0].payload.path, "/settings/application#pro");
                assert.doesNotMatch(
                    JSON.stringify(rows),
                    /license_revoked|fingerprint|credential|2026-10-30/,
                );
            },
        );

        await t.test(
            "a pre-upgrade email keeps its delivery identity",
            async () => {
                const existing = await sql.query(
                    `UPDATE stash.notification_delivery SET dedupe_key=$1 RETURNING id`,
                    [legacyKey],
                );
                await report(issue, signal());
                const rows = await sql.query(
                    `SELECT id,dedupe_key FROM stash.notification_delivery`,
                );
                assert.deepEqual(rows.rows, [
                    { id: existing.rows[0].id, dedupe_key: legacyKey },
                ]);
            },
        );

        await t.test(
            "delivery retries a known transient rejection without changing its idempotency identity",
            async () => {
                const ids: string[] = [];
                const transport: Parameters<typeof deliverOne>[2] = async (
                    input,
                ) => {
                    ids.push(input.id);
                    assert.equal(input.recipient, "a@example.invalid");
                    return ids.length === 1
                        ? {
                              status: "pending",
                              code: "provider_rate_limited",
                              retrySeconds: 60,
                          }
                        : { status: "accepted" };
                };
                assert.equal(
                    await deliverOne(signal(), new Date(), transport),
                    "pending",
                );
                await sql.query(
                    `UPDATE stash.notification_delivery SET available_at=now()`,
                );
                assert.equal(
                    await deliverOne(signal(), new Date(), transport),
                    "accepted",
                );
                assert.equal(ids.length, 2);
                assert.equal(ids[0], ids[1]);
            },
        );

        await t.test(
            "new episodes respect a six-hour cooldown and remain retryable",
            async () => {
                const next = { ...issue, since: "2026-10-30T01:00:00Z" };
                await assert.rejects(report(next, signal()), {
                    message: "pro_issue_notification_unavailable",
                });
                await sql.query(
                    `UPDATE stash.notification_delivery SET created_at=now()-interval '7 hours'`,
                );
                await report(next, signal());
                assert.equal(
                    (
                        await sql.query(
                            `SELECT count(*)::int AS count FROM stash.notification_delivery`,
                        )
                    ).rows[0].count,
                    2,
                );
            },
        );

        await t.test(
            "demotion cancels a queued admin alert before any transport call",
            async () => {
                await sql.query(
                    `UPDATE stash.user_role SET role='user' WHERE "user"='notice-a'`,
                );
                assert.equal(
                    await deliverOne(signal(), new Date(), async () => {
                        throw new Error("Must not send");
                    }),
                    "cancelled",
                );
                const rows = (
                    await sql.query(
                        `SELECT error_code FROM stash.notification_delivery WHERE status='cancelled'`,
                    )
                ).rows;
                assert.equal(rows[0].error_code, "administrator_required");
                await sql.query(
                    `UPDATE stash.user_role SET role='admin' WHERE "user"='notice-a'`,
                );
            },
        );

        await t.test(
            "latest opt-out cancels already queued delivery",
            async () => {
                await sql.query(`DELETE FROM stash.notification_delivery`);
                await report(issue, signal());
                await sql.query(
                    `UPDATE stash.notification_preference SET config='{}' WHERE "user"='notice-a'`,
                );
                assert.equal(
                    await deliverOne(signal(), new Date(), async () => {
                        throw new Error("Must not send");
                    }),
                    "cancelled",
                );
                await sql.query(
                    `UPDATE stash.notification_preference SET config=$1 WHERE "user"='notice-a'`,
                    [
                        JSON.stringify(
                            preferencesSchema.parse({ email: ["pro_issue"] }),
                        ),
                    ],
                );
            },
        );

        await t.test(
            "configuration failures defer and provider disable prevents enqueue",
            async () => {
                await sql.query(`DELETE FROM stash.notification_delivery`);
                await report(issue, signal());
                await sql.query(
                    `UPDATE stash.notification_preference SET config='{"email":["invalid"]}' WHERE "user"='notice-a'`,
                );
                assert.equal(
                    await deliverOne(signal(), new Date(), async () => {
                        throw new Error("Must not send");
                    }),
                    "pending",
                );
                const row = (
                    await sql.query(
                        `SELECT error_code FROM stash.notification_delivery`,
                    )
                ).rows[0];
                assert.equal(row.error_code, "pro_notification_deferred");
                await sql.query(`DELETE FROM stash.notification_delivery`);
                await sql.query(
                    `UPDATE stash.notification_preference SET config=$1 WHERE "user"='notice-a'`,
                    [
                        JSON.stringify(
                            preferencesSchema.parse({ email: ["pro_issue"] }),
                        ),
                    ],
                );
                process.env.STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED = "false";
                invalidateInstanceConfig();
                await report(issue, signal());
                assert.equal(
                    (
                        await sql.query(
                            `SELECT count(*)::int AS count FROM stash.notification_delivery`,
                        )
                    ).rows[0].count,
                    0,
                );
                process.env.STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED = "true";
                invalidateInstanceConfig();
            },
        );

        await t.test(
            "daily queue limits defer the report until capacity returns",
            async () => {
                await sql.query(
                    `INSERT INTO stash.notification_delivery("user",channel,event,dedupe_key,payload) SELECT 'notice-a','email','test','fixture-'||n,'{"title":"Fixture","body":"Fixture","path":"/dashboard"}' FROM generate_series(1,20) n`,
                );
                await assert.rejects(report(issue, signal()), {
                    message: "pro_issue_notification_unavailable",
                });
                assert.equal(
                    (
                        await sql.query(
                            `SELECT count(*)::int AS count FROM stash.notification_delivery WHERE event='pro_issue'`,
                        )
                    ).rows[0].count,
                    0,
                );
                await sql.query(`DELETE FROM stash.notification_delivery`);
                await report(issue, signal());
                assert.equal(
                    (
                        await sql.query(
                            `SELECT count(*)::int AS count FROM stash.notification_delivery`,
                        )
                    ).rows[0].count,
                    1,
                );
            },
        );

        await t.test(
            "uncertain provider acceptance is retained without an automatic duplicate",
            async () => {
                let sent = 0;
                const transport: Parameters<typeof deliverOne>[2] =
                    async () => {
                        sent++;
                        return {
                            status: "uncertain",
                            code: "provider_response_uncertain",
                        };
                    };
                assert.equal(
                    await deliverOne(signal(), new Date(), transport),
                    "uncertain",
                );
                await report(issue, signal());
                assert.equal(
                    await deliverOne(signal(), new Date(), transport),
                    null,
                );
                assert.equal(sent, 1);
            },
        );

        await t.test(
            "push fan-out deduplicates each current owned device",
            async () => {
                await sql.query(`DELETE FROM stash.notification_delivery`);
                await sql.query(
                    `UPDATE stash.notification_preference SET config=$1 WHERE "user"='notice-a'`,
                    [
                        JSON.stringify(
                            preferencesSchema.parse({ push: ["pro_issue"] }),
                        ),
                    ],
                );
                await sql.query(
                    `INSERT INTO stash.push_subscription("user",endpoint_hash,subscription,label) VALUES ('notice-a',$1,'fixture','one'),('notice-a',$2,'fixture','two'),('notice-user',$3,'fixture','foreign')`,
                    ["a".repeat(128), "b".repeat(128), "c".repeat(128)],
                );
                const oldDevice = await sql.query(
                    `INSERT INTO stash.notification_delivery("user",channel,event,dedupe_key,payload,device_id)
                     SELECT "user",'push','pro_issue',$1||':'||id,'{"title":"Fixture","body":"Fixture","path":"/dashboard"}',id
                     FROM stash.push_subscription WHERE "user"='notice-a' AND label='one'
                     RETURNING id`,
                    [legacyKey],
                );
                await Promise.all([
                    report(issue, signal()),
                    report(issue, signal()),
                ]);
                const rows = (
                    await sql.query(
                        `SELECT d.id,d.dedupe_key,d.device_id,s."user" FROM stash.notification_delivery d JOIN stash.push_subscription s ON s.id=d.device_id`,
                    )
                ).rows;
                assert.equal(rows.length, 2);
                assert.equal(new Set(rows.map((row) => row.device_id)).size, 2);
                assert.ok(rows.every((row) => row.user === "notice-a"));
                assert.ok(rows.some((row) => row.id === oldDevice.rows[0].id));
                assert.ok(
                    rows.some((row) =>
                        /^pro-issue:v2:[a-f0-9]{128}:/.test(row.dedupe_key),
                    ),
                );
            },
        );

        await t.test(
            "cancellation while an owner is locked rolls back without queueing",
            async () => {
                await sql.query(`DELETE FROM stash.notification_delivery`);
                const blocker = new pg.Client({ connectionString: url.href });
                await blocker.connect();
                try {
                    await blocker.query("BEGIN");
                    await blocker.query(
                        `SELECT id FROM stash."user" WHERE id='notice-a' FOR UPDATE`,
                    );
                    const controller = new AbortController();
                    const pending = report(issue, controller.signal);
                    setTimeout(() => controller.abort(), 50);
                    await assert.rejects(pending, {
                        message: "pro_issue_notification_unavailable",
                    });
                    assert.equal(
                        (
                            await sql.query(
                                `SELECT count(*)::int AS count FROM stash.notification_delivery`,
                            )
                        ).rows[0].count,
                        0,
                    );
                } finally {
                    await blocker.query("ROLLBACK");
                    await blocker.end();
                }
            },
        );
    } finally {
        await closeDatabase?.();
        process.env = original;
        await client?.end();
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
