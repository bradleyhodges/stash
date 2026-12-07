import "server-only";

import { getDatabase } from "@repo/database/drizzle/client";
import { queryRows, sql } from "@repo/database/drizzle/query";
import { inTransaction, type Transaction } from "@repo/database/transaction";
import { z } from "zod/v4";
import { enabled } from "./configuration";
import { NotificationError } from "./errors";
import type { Payload } from "./message";
import { enqueueInTransaction } from "./repository/delivery";
import {
    type ApplicationSettings,
    channels,
    preferencesSchema,
} from "./schemas";
import { configuration } from "./store";

const noticeSchema = z.strictObject({
    key: z.string().regex(/^[a-f0-9]{128}$/),
    legacyKey: z.string().regex(/^[a-f0-9]{64}$/),
    kind: z.enum(["licensing", "connectivity"]),
});

export type ProIssueNotice = z.infer<typeof noticeSchema>;

/**
 * Queues an issue for currently opted-in administrators.
 *
 * @param input - The Pro issue kind and stable deduplication keys.
 * @param signal - Cancellation from the Pro report job.
 *
 * @throws {NotificationError} If a recipient remains deferred after the scan.
 */
export const enqueueProIssue = async (
    input: ProIssueNotice,
    signal: AbortSignal,
): Promise<void> => {
    signal.throwIfAborted();
    const notice = noticeSchema.parse(input);
    const app = await configuration(signal);
    let after = "";
    let complete = true;

    // Page by user ID and commit per recipient so failures leave successful deliveries queued
    while (true) {
        const recipients = await queryRows<{ id: string }>(
            getDatabase(),
            sql`
            select u.id from stash."user" u join stash.user_role r on r."user"=u.id
            join stash.notification_preference p on p."user"=u.id
            where r.role='admin' and u.id>${after} order by u.id limit 50`,
            signal,
        );

        for (const recipient of recipients) {
            signal.throwIfAborted();
            try {
                const queued = await inTransaction((transaction) =>
                    enqueueForAdministrator(
                        transaction,
                        recipient.id,
                        notice,
                        app.config,
                        signal,
                    ),
                );
                if (!queued) complete = false;
            } catch {
                // Keep processing other administrators and leave this report eligible for retry
                signal.throwIfAborted();
                complete = false;
            }
            after = recipient.id;
        }

        if (recipients.length < 50) break;
    }

    signal.throwIfAborted();

    if (!complete)
        throw new NotificationError("Pro notification is deferred", 503);
};

/**
 * Rechecks administrator authority and opt-in under the lock shared with queue writers.
 *
 * @param transaction - The recipient's queue transaction.
 * @param user - The notification recipient.
 * @param notice - The Pro issue kind and current and legacy deduplication keys.
 * @param app - The effective provider configuration.
 * @param signal - Cancellation from the Pro report job.
 *
 * @returns Whether the report is complete for this recipient. A rate limit leaves it open for retry.
 */
const enqueueForAdministrator = async (
    transaction: Transaction,
    user: string,
    notice: ProIssueNotice,
    app: ApplicationSettings,
    signal: AbortSignal,
): Promise<boolean> => {
    signal.throwIfAborted();

    // Bound lock contention and each statement well inside the report deadline
    await transaction`set local statement_timeout='2s'`;
    await transaction`set local lock_timeout='1s'`;

    const recipients = await transaction`
        select u.id from stash."user" u join stash.user_role r on r."user"=u.id
        where u.id=${user} and r.role='admin' for update of u,r`;
    signal.throwIfAborted();
    if (!recipients.length) return true;

    const [row] = await transaction<{ config: unknown }[]>`
        select config from stash.notification_preference where "user"=${user}`;
    const prefs = preferencesSchema.parse(row?.config ?? {});

    const prefix = `pro-issue:v2:${notice.key}`;
    const legacyPrefix = `pro-issue:v1:${notice.legacyKey}`;
    let complete = true;

    for (const channel of channels) {
        signal.throwIfAborted();
        if (
            !enabled(app, channel, "pro_issue") ||
            !prefs[channel].includes("pro_issue")
        )
            continue;

        const devices =
            channel === "push"
                ? await transaction<
                      { id: string }[]
                  >`select id from stash.push_subscription where "user"=${user} order by id limit 10`
                : [null];

        for (const device of devices) {
            signal.throwIfAborted();
            const suffix = device ? `:${device.id}` : "";
            const key = `${prefix}${suffix}`;

            // A delivery keeps its original queue identity across the hash upgrade
            const existing = await transaction`
                select id from stash.notification_delivery
                where "user"=${user} and channel=${channel}
                and dedupe_key in (${key},${`${legacyPrefix}${suffix}`}) limit 1`;
            if (existing.length) continue;

            // Suppress bursts of different failure codes during an unstable connection
            const recent = await transaction`
                select id from stash.notification_delivery where "user"=${user}
                and channel=${channel} and event='pro_issue' and created_at>now()-interval '6 hours'
                and dedupe_key not like ${`${prefix}%`}
                and dedupe_key not like ${`${legacyPrefix}%`} limit 1`;
            signal.throwIfAborted();
            if (recent.length) {
                complete = false;

                continue;
            }

            const queued = await enqueueInTransaction(
                transaction,
                {
                    user,
                    channel,
                    event: "pro_issue",
                    key,
                    payload: issuePayload(notice),
                    device: device?.id,
                },
                signal,
            );
            if (!queued) complete = false;
        }
    }

    // A cancelled transaction cannot acknowledge a partially completed report
    signal.throwIfAborted();

    return complete;
};

/** Fixed, non-sensitive copy remains accurate even if the check recovers before delivery. */
const issuePayload = (notice: ProIssueNotice): Payload => ({
    title: "Stash Pro needs attention",
    body:
        notice.kind === "licensing"
            ? "A recent check could not verify this instance's Pro license. Open Stash to review the current status. Previously confirmed features remain enabled."
            : "A recent Pro entitlement check could not complete. Stash will check again automatically. Open Stash for the current status; previously confirmed features remain enabled.",
    path: "/settings/application#pro",
});
