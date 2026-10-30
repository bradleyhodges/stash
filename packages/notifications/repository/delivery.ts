import "server-only";

import { ulidSchema } from "@repo/database/records/identifiers";
import {
    inTransaction,
    lockOwner,
    type SqlRow,
    type Transaction,
} from "@repo/database/transaction";
import { z } from "zod/v4";

import { NotificationError } from "../errors";
import { type Payload, payloadSchema } from "../message";
import { type Channel, channels, type EventType, events } from "../schemas";

export interface EnqueueInput {
    user: string;
    channel: Channel;
    event: EventType | "test";
    key: string;
    payload: Payload;
    device?: string;
}
export async function enqueueInTransaction(
    sql: Transaction,
    input: EnqueueInput,
    signal?: AbortSignal,
) {
    signal?.throwIfAborted();
    z.enum(channels).parse(input.channel);
    z.enum([...events, "test"]).parse(input.event);
    z.string().min(1).max(500).parse(input.key);
    const payload = payloadSchema.parse(input.payload);
    if (Buffer.byteLength(JSON.stringify(payload)) > 64000)
        throw new NotificationError("Notification is too large");
    await lockOwner(sql, input.user);
    signal?.throwIfAborted();
    if (
        input.device &&
        !(
            await sql`select id from stash.push_subscription where id=${input.device} and "user"=${input.user}`
        ).length
    )
        throw new NotificationError("Device is unavailable", 404);
    if (input.channel === "push" && !input.device)
        throw new NotificationError("Device is unavailable", 404);
    if (
        input.event === "test" &&
        (
            await sql`select id from stash.notification_delivery where "user"=${input.user} and event='test' and created_at>now()-interval '10 minutes' limit 1`
        ).length
    )
        throw new NotificationError(
            "Wait ten minutes before sending another test",
            429,
        );
    if (
        input.event !== "monthly_digest" &&
        (
            await sql`select id from stash.notification_delivery where "user"=${input.user} and channel=${input.channel} and created_at>now()-interval '1 day' limit 20`
        ).length >= 20
    )
        return false;
    signal?.throwIfAborted();
    const rows =
        await sql`insert into stash.notification_delivery("user",channel,event,dedupe_key,payload,device_id) values(${input.user},${input.channel},${input.event},${input.key},${sql.json(payload)},${input.device ?? null}) on conflict("user",channel,dedupe_key) do nothing returning id`;
    signal?.throwIfAborted();

    return rows.length > 0;
}
export const enqueueNotification = (input: EnqueueInput) =>
    inTransaction((sql) => enqueueInTransaction(sql, input));
export async function claimDeliveryInTransaction(sql: Transaction) {
    // An expired send may already have reached a provider without idempotency support.
    await sql`update stash.notification_delivery set status='uncertain',error_code='worker_interrupted',completed_at=now(),lease_token=null,lease_until=null where id in(select id from stash.notification_delivery where status='sending' and lease_until<now() limit 500 for update skip locked)`;
    const [row] = await sql<
        SqlRow<"notification_delivery">[]
    >`update stash.notification_delivery set status='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes' where id in(select id from stash.notification_delivery where status='pending' and available_at<=now() order by available_at,id limit 1 for update skip locked) returning *`;

    return row ? { ...row, attempts: Number(row.attempts) } : null;
}
export const claimDelivery = () => inTransaction(claimDeliveryInTransaction);
const finishSchema = z.object({
    id: ulidSchema,
    lease: z.uuid(),
    status: z.enum(["pending", "accepted", "failed", "uncertain", "cancelled"]),
    code: z.string().max(80).nullish(),
    provider: z.string().max(200).nullish(),
    retrySeconds: z.number().int().min(1).max(86400),
});
export async function finishDeliveryInTransaction(
    sql: Transaction,
    input: z.infer<typeof finishSchema>,
) {
    const c = finishSchema.parse(input);
    const result =
        await sql`update stash.notification_delivery set status=case when ${c.status}='pending' and attempts>=4 then 'failed' else ${c.status} end,error_code=${c.code ?? null},provider_id=${c.provider ?? null},available_at=now()+make_interval(secs=>${c.retrySeconds}),lease_token=null,lease_until=null,completed_at=case when ${c.status}='pending' and attempts<4 then null else now() end where id=${c.id} and lease_token=${c.lease} and status='sending' and lease_until>clock_timestamp() returning id`;
    if (!result.length)
        throw new NotificationError("Delivery lease expired", 409);
}
export const finishDelivery = (input: z.infer<typeof finishSchema>) =>
    inTransaction((sql) => finishDeliveryInTransaction(sql, input));
export const claimSchedule = () =>
    inTransaction(async (sql) => {
        const [row] = await sql<
            SqlRow<"notification_preference">[]
        >`update stash.notification_preference set next_scan_at=now()+interval '1 hour' where "user" in(select "user" from stash.notification_preference where next_scan_at<=now() order by next_scan_at,"user" limit 1 for update skip locked) returning *`;

        return row ?? null;
    });
export const pruneNotifications = () =>
    inTransaction(async (sql) => {
        await sql`delete from stash.notification_delivery where id in(select id from stash.notification_delivery where created_at<now()-interval '90 days' and status not in('pending','sending') order by created_at limit 500)`;
        await sql`delete from stash.application_audit where id in(select id from stash.application_audit where created_at<now()-interval '1 year' order by created_at limit 500)`;
    });
