import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { ulidSchema } from "@repo/shared/records/identifiers";
import { digestSchema } from "../../notifications/digest";
import {
    claimDeliveryInTransaction,
    enqueueInTransaction,
    finishDeliveryInTransaction,
} from "../../notifications/repository/delivery";
import { buildDigest } from "../../notifications/repository/digest";
import { preferencesSchema } from "../../notifications/schemas";
import { inTransaction, requireRow, transactionClient } from "../transaction";

/** Read-only response contracts followed by isolated, rolled-back permission and queue checks. */
async function main() {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");
    const { adminInTransaction, userInTransaction } = await import(
        "../../notifications/repository/settings"
    );
    const db = transactionClient();
    try {
        const users = await db<
            { id: string }[]
        >`select id from stash."user" order by id limit 10`;
        for (const { id } of users) {
            const direct = await buildDigest(id, "2026-09-01");
            digestSchema.parse(direct);
            const [owned] = await db<
                { count: number }[]
            >`select count(*)::int as count from stash.redbark_account a join stash.user_redbark u on u.id=a.user_redbark_id where a."user"=${id} and u."user"=${id} and a.deleted_at is null`;
            assert.equal(direct.accountCount, owned.count);
            assert.equal(direct.month, "2026-09-01");
        }
        const rollback = Symbol("rollback"),
            payload = {
                title: "Fixture",
                body: "Fixture notification",
                path: "/dashboard" as const,
            };
        let verified = false;
        try {
            await inTransaction(async (sql) => {
                const user = `test-notify-${randomUUID()}`,
                    other = `test-notify-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                await assert.rejects(
                    () =>
                        adminInTransaction(sql, user, {
                            action: "role",
                            userId: user,
                            role: "admin",
                        }),
                    /Administrator access required/,
                );
                await sql`insert into stash.user_role("user",role) values(${user},'admin')`;
                const settings = requireRow(
                    await sql<
                        { version: number }[]
                    >`select version from stash.instance_config where singleton`,
                );
                const change = {
                    action: "settings" as const,
                    version: settings.version,
                    values: { instance_name: "Notification verification" },
                };
                await adminInTransaction(sql, user, change);
                await assert.rejects(
                    () => adminInTransaction(sql, user, change),
                    /Settings changed/,
                );
                await sql`update stash.user_role set role='user' where "user"<>${user}`;
                await assert.rejects(
                    () =>
                        adminInTransaction(sql, user, {
                            action: "role",
                            userId: user,
                            role: "user",
                        }),
                    /cannot remove your own administrator role/,
                );
                await adminInTransaction(sql, user, {
                    action: "role",
                    userId: other,
                    role: "admin",
                });
                // Another administrator exists, but self-demotion is still refused.
                await assert.rejects(
                    () =>
                        adminInTransaction(sql, user, {
                            action: "role",
                            userId: user,
                            role: "user",
                        }),
                    /cannot remove your own administrator role/,
                );
                await adminInTransaction(sql, other, {
                    action: "role",
                    userId: user,
                    role: "user",
                });
                await assert.rejects(
                    () => adminInTransaction(sql, user, change),
                    /Administrator access required/,
                );
                const preference = {
                    action: "preferences" as const,
                    version: 0,
                    config: preferencesSchema.parse({}),
                    webhook: null,
                };
                await userInTransaction(sql, user, preference);
                await assert.rejects(
                    () => userInTransaction(sql, user, preference),
                    /Settings changed/,
                );
                const endpoint = `https://web.push.apple.com/${randomUUID()}`;
                const deviceInput = {
                    action: "subscribe" as const,
                    hash: createHash("sha512").update(endpoint).digest("hex"),
                    legacyHash: createHash("sha256")
                        .update(endpoint)
                        .digest("hex"),
                    subscription: "encrypted-fixture",
                    label: "Fixture browser",
                };
                const legacy = requireRow(
                    await sql<
                        { id: string }[]
                    >`insert into stash.push_subscription ("user",endpoint_hash,subscription,label)
                        values(${user},${deviceInput.legacyHash},'older-fixture','Older registration') returning id`,
                );
                await enqueueInTransaction(sql, {
                    user,
                    channel: "push",
                    event: "bill_due",
                    key: "pending-browser-fixture",
                    payload,
                    device: legacy.id,
                });
                await assert.rejects(
                    () => userInTransaction(sql, other, deviceInput),
                    /another account/,
                );
                await userInTransaction(sql, user, deviceInput);
                const devices = await sql<
                    { id: string; endpoint_hash: string; label: string }[]
                >`select id,endpoint_hash,label from stash.push_subscription where "user"=${user}`;
                assert.deepEqual(
                    devices.map((row) => ({ ...row })),
                    [
                        {
                            id: legacy.id,
                            endpoint_hash: deviceInput.hash,
                            label: deviceInput.label,
                        },
                    ],
                );
                const device = legacy.id;
                assert.equal(ulidSchema.parse(device), device);
                const afterChange = await sql<
                    { device_id: string }[]
                >`select device_id from stash.notification_delivery where "user"=${user} and channel='push'`;
                assert.deepEqual(
                    afterChange.map((row) => row.device_id),
                    [device],
                );
                await assert.rejects(
                    () => userInTransaction(sql, other, deviceInput),
                    /another account/,
                );
                await userInTransaction(sql, other, {
                    action: "unsubscribe",
                    id: device,
                });
                assert.equal(
                    (
                        await sql`select id from stash.push_subscription where id=${device}`
                    ).length,
                    1,
                );
                await assert.rejects(
                    () =>
                        enqueueInTransaction(sql, {
                            user: other,
                            channel: "push",
                            event: "bill_due",
                            key: "fixture",
                            payload,
                            device,
                        }),
                    /Device is unavailable/,
                );
                const entry = {
                    user,
                    channel: "email" as const,
                    event: "monthly_digest" as const,
                    key: "fixture",
                    payload,
                };
                assert.equal(await enqueueInTransaction(sql, entry), true);
                assert.equal(await enqueueInTransaction(sql, entry), false);
                await enqueueInTransaction(sql, {
                    ...entry,
                    event: "test",
                    key: "test",
                });
                await assert.rejects(
                    () =>
                        enqueueInTransaction(sql, {
                            ...entry,
                            event: "test",
                            channel: "sms",
                            key: "second",
                        }),
                    /Wait ten minutes/,
                );
                await sql`update stash.notification_delivery set available_at='1900-01-01' where "user"=${user} and event='monthly_digest'`;
                const job = await claimDeliveryInTransaction(sql);
                assert.ok(job);
                assert.equal(ulidSchema.parse(job.id), job.id);
                assert.equal(job.user, user);
                assert.ok(job.lease_token);
                const lease = job.lease_token;
                await assert.rejects(
                    () =>
                        finishDeliveryInTransaction(sql, {
                            id: job.id,
                            lease: randomUUID(),
                            status: "accepted",
                            retrySeconds: 60,
                        }),
                    /lease expired/,
                );
                await finishDeliveryInTransaction(sql, {
                    id: job.id,
                    lease: job.lease_token,
                    status: "pending",
                    retrySeconds: 60,
                });
                await sql`update stash.notification_delivery set status='sending',attempts=4,lease_token=${job.lease_token},lease_until=now()+interval '1 minute' where id=${job.id}`;
                await finishDeliveryInTransaction(sql, {
                    id: job.id,
                    lease: job.lease_token,
                    status: "pending",
                    retrySeconds: 60,
                });
                assert.equal(
                    requireRow(
                        await sql<
                            { status: string }[]
                        >`select status from stash.notification_delivery where id=${job.id}`,
                    ).status,
                    "failed",
                );
                await sql`update stash.notification_delivery set status='sending',lease_token=${job.lease_token},lease_until=now()-interval '1 minute' where id=${job.id}`;
                await assert.rejects(
                    () =>
                        finishDeliveryInTransaction(sql, {
                            id: job.id,
                            lease,
                            status: "accepted",
                            retrySeconds: 60,
                        }),
                    /lease expired/,
                );
                await claimDeliveryInTransaction(sql);
                assert.equal(
                    requireRow(
                        await sql<
                            { status: string }[]
                        >`select status from stash.notification_delivery where id=${job.id}`,
                    ).status,
                    "uncertain",
                );
                const tables = [
                    "user_role",
                    "instance_config",
                    "application_audit",
                    "notification_preference",
                    "push_subscription",
                    "notification_delivery",
                    "notification_job",
                ];
                for (const name of tables) {
                    const result = requireRow(
                        await sql<
                            { exposed: boolean }[]
                        >`select exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a where n.nspname='stash' and c.relname=${name} and a.grantee=0 and a.privilege_type='SELECT') as exposed`,
                    );
                    assert.equal(result.exposed, false);
                }
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        console.log(
            "Digest response contracts, admin revocation, last-admin guard, device ownership, deduplication, throttles and lease recovery passed; fixtures rolled back, no messages sent.",
        );
    } finally {
        await db.end();
    }
}
main().catch((error) => {
    console.error(
        error instanceof Error
            ? error.stack
            : "Notification verification failed",
    );
    process.exitCode = 1;
});
