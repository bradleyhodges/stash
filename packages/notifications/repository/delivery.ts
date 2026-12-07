import "server-only";

import {
    inTransaction,
    lockOwner,
    type SqlRow,
    type Transaction,
} from "@repo/database/transaction";
import { ulidSchema } from "@repo/shared/records/identifiers";
import { z } from "zod/v4";
import { NotificationError } from "../errors";
import { type Payload, payloadSchema } from "../message";
import { type Channel, channels, type EventType, events } from "../schemas";

const MAX_PAYLOAD_BYTES = 64_000;

const finishSchema = z.object({
    id: ulidSchema,
    lease: z.uuid(),
    status: z.enum(["pending", "accepted", "failed", "uncertain", "cancelled"]),
    code: z.string().max(80).nullish(),
    provider: z.string().max(200).nullish(),
    retrySeconds: z.number().int().min(1).max(86400),
});

export interface EnqueueInput {
    user: string;
    channel: Channel;
    event: EventType | "test";
    key: string;
    payload: Payload;
    device?: string;
}

/**
 * Adds a delivery under the owner's transaction lock.
 *
 * @param sql - The active transaction.
 * @param input - The owner, channel, deduplication key and delivery payload.
 * @param signal - Optional cancellation for callers that acknowledge a queue write.
 *
 * @returns Whether the insert succeeded. Daily limits and duplicate keys return false.
 *
 * @throws {NotificationError} If the device is unavailable, the payload is too large or a test is sent too soon.
 */
export const enqueueInTransaction = async (
    sql: Transaction,
    input: EnqueueInput,
    signal?: AbortSignal,
): Promise<boolean> => {
    signal?.throwIfAborted();
    z.enum(channels).parse(input.channel);
    z.enum([...events, "test"]).parse(input.event);
    z.string().min(1).max(500).parse(input.key);
    const payload = payloadSchema.parse(input.payload);
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_PAYLOAD_BYTES)
        throw new NotificationError("Notification is too large");

    // Check devices and quotas under the same lock as the eventual insert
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

    // The queue's unique key makes a repeated enqueue harmless
    signal?.throwIfAborted();
    const rows =
        await sql`insert into stash.notification_delivery("user",channel,event,dedupe_key,payload,device_id) values(${input.user},${input.channel},${input.event},${input.key},${sql.json(payload)},${input.device ?? null}) on conflict("user",channel,dedupe_key) do nothing returning id`;
    signal?.throwIfAborted();

    return rows.length > 0;
};

export const enqueueNotification = (input: EnqueueInput): Promise<boolean> =>
    inTransaction((sql) => enqueueInTransaction(sql, input));

type ClaimedDelivery = Omit<SqlRow<"notification_delivery">, "attempts"> & {
    attempts: number;
};

/** Leases the earliest available delivery after reconciling expired sends. */
export const claimDeliveryInTransaction = async (
    sql: Transaction,
): Promise<ClaimedDelivery | null> => {
    // An expired send may already have reached a provider without idempotency support
    await sql`update stash.notification_delivery set status='uncertain',error_code='worker_interrupted',completed_at=now(),lease_token=null,lease_until=null where id in(select id from stash.notification_delivery where status='sending' and lease_until<now() limit 500 for update skip locked)`;

    // Skip rows another worker has locked so overlapping runs claim different deliveries
    const [row] = await sql<
        SqlRow<"notification_delivery">[]
    >`update stash.notification_delivery set status='sending',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes' where id in(select id from stash.notification_delivery where status='pending' and available_at<=now() order by available_at,id limit 1 for update skip locked) returning *`;

    return row ? { ...row, attempts: Number(row.attempts) } : null;
};

export const claimDelivery = (): Promise<ClaimedDelivery | null> =>
    inTransaction(claimDeliveryInTransaction);

/** Records an outcome only while the caller still owns the delivery lease. */
export const finishDeliveryInTransaction = async (
    sql: Transaction,
    input: z.infer<typeof finishSchema>,
): Promise<void> => {
    const outcome = finishSchema.parse(input);

    // A pending outcome uses the next available time unless the attempt limit has been reached
    const result =
        await sql`update stash.notification_delivery set status=case when ${outcome.status}='pending' and attempts>=4 then 'failed' else ${outcome.status} end,error_code=${outcome.code ?? null},provider_id=${outcome.provider ?? null},available_at=now()+make_interval(secs=>${outcome.retrySeconds}),lease_token=null,lease_until=null,completed_at=case when ${outcome.status}='pending' and attempts<4 then null else now() end where id=${outcome.id} and lease_token=${outcome.lease} and status='sending' and lease_until>clock_timestamp() returning id`;
    if (!result.length)
        throw new NotificationError("Delivery lease expired", 409);
};

export const finishDelivery = (
    input: z.infer<typeof finishSchema>,
): Promise<void> =>
    inTransaction((sql) => finishDeliveryInTransaction(sql, input));

/** Claims the earliest due schedule and advances it before scanning outside the transaction. */
export const claimSchedule = (): Promise<SqlRow<"notification_preference">> =>
    inTransaction(async (sql) => {
        const [row] = await sql<
            SqlRow<"notification_preference">[]
        >`update stash.notification_preference set next_scan_at=now()+interval '1 hour' where "user" in(select "user" from stash.notification_preference where next_scan_at<=now() order by next_scan_at,"user" limit 1 for update skip locked) returning *`;

        return row ?? null;
    });

/** Prunes bounded batches of terminal deliveries and expired settings audits. */
export const pruneNotifications = (): Promise<void> =>
    inTransaction(async (sql) => {
        await sql`delete from stash.notification_delivery where id in(select id from stash.notification_delivery where created_at<now()-interval '90 days' and status not in('pending','sending') order by created_at limit 500)`;
        await sql`delete from stash.application_audit where id in(select id from stash.application_audit where created_at<now()-interval '1 year' order by created_at limit 500)`;
    });
