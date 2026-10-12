import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
    claimDeliveryInTransaction,
    enqueueInTransaction,
    finishDeliveryInTransaction,
} from "../../notifications/repository/delivery";
import { buildDigest } from "../../notifications/repository/digest";
import {
    adminInTransaction,
    userInTransaction,
} from "../../notifications/repository/settings";
import { preferencesSchema, settingsSchema } from "../../notifications/schemas";
import { ulidSchema } from "../records/identifiers";
import { inTransaction, requireRow, transactionClient } from "../transaction";

/** Read-only migration parity followed by isolated, rolled-back permission and queue checks. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    try {
        const users = await db<
            { id: string }[]
        >`select id from public."User" order by id limit 10`;
        for (const { id } of users) {
            const direct = await buildDigest(id, "2026-09-01");
            const old = requireRow(
                await db<
                    { data: typeof direct }[]
                >`select public.notification_digest(${id},'2026-09-01'::date) as data`,
            ).data;
            const normalize = (d: typeof direct) => ({
                ...d,
                observedAt: d.observedAt
                    ? new Date(d.observedAt).toISOString()
                    : null,
            });
            assert.deepEqual(
                normalize(direct),
                normalize(old),
                "Digest must preserve cached ownership, classification and amounts",
            );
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
                    await sql`insert into public."User"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                await assert.rejects(
                    () =>
                        adminInTransaction(sql, user, {
                            action: "role",
                            userId: user,
                            role: "admin",
                        }),
                    /Administrator access required/,
                );
                await sql`insert into public.user_role("user",role) values(${user},'admin')`;
                const settings = requireRow(
                    await sql<
                        { version: number }[]
                    >`select version from public.application_settings where id`,
                );
                const change = {
                    action: "settings" as const,
                    version: settings.version,
                    config: settingsSchema.parse({}),
                    secrets: {},
                };
                await adminInTransaction(sql, user, change);
                await assert.rejects(
                    () => adminInTransaction(sql, user, change),
                    /Settings changed/,
                );
                await sql`update public.user_role set role='user' where "user"<>${user}`;
                await assert.rejects(
                    () =>
                        adminInTransaction(sql, user, {
                            action: "role",
                            userId: user,
                            role: "user",
                        }),
                    /Keep at least one administrator/,
                );
                await adminInTransaction(sql, user, {
                    action: "role",
                    userId: other,
                    role: "admin",
                });
                await adminInTransaction(sql, user, {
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
                const deviceInput = {
                    action: "subscribe" as const,
                    hash: randomUUID(),
                    subscription: "encrypted-fixture",
                    label: "Fixture browser",
                };
                await userInTransaction(sql, user, deviceInput);
                await assert.rejects(
                    () => userInTransaction(sql, other, deviceInput),
                    /another account/,
                );
                const device = requireRow(
                    await sql<
                        { id: string }[]
                    >`select id from public.push_subscription where "user"=${user}`,
                ).id;
                assert.equal(ulidSchema.parse(device), device);
                await userInTransaction(sql, other, {
                    action: "unsubscribe",
                    id: device,
                });
                assert.equal(
                    (
                        await sql`select id from public.push_subscription where id=${device}`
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
                await sql`update public.notification_delivery set available_at='1900-01-01' where "user"=${user} and event='monthly_digest'`;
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
                await sql`update public.notification_delivery set status='sending',attempts=4,lease_token=${job.lease_token},lease_until=now()+interval '1 minute' where id=${job.id}`;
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
                        >`select status from public.notification_delivery where id=${job.id}`,
                    ).status,
                    "failed",
                );
                await sql`update public.notification_delivery set status='sending',lease_token=${job.lease_token},lease_until=now()-interval '1 minute' where id=${job.id}`;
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
                        >`select status from public.notification_delivery where id=${job.id}`,
                    ).status,
                    "uncertain",
                );
                const tables = [
                    "user_role",
                    "application_settings",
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
                        >`select has_table_privilege('anon',${`public.${name}`},'select') or has_table_privilege('authenticated',${`public.${name}`},'select') as exposed`,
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
            "Digest parity, admin revocation, last-admin guard, device ownership, deduplication, throttles and lease recovery passed; fixtures rolled back, no messages sent.",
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
