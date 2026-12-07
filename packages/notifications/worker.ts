import "server-only";

import { readBudgetPlan } from "@repo/database/budget/read";
import { planOccurrences } from "@repo/database/budget/schedule";
import { paymentDay } from "@repo/database/calendar/holidays";
import {
    type DatabaseClient,
    getDatabase,
} from "@repo/database/drizzle/client";
import { queryOne, queryRows, sql } from "@repo/database/drizzle/query";
import { readRentalPaymentStatuses } from "@repo/database/income/rental-payment-read";
import { getInstanceConfig } from "@repo/database/instance-config";
import { z } from "zod/v4";
import { calendarParts, priorMonth } from "./digest";
import { type Payload, payloadSchema } from "./message";
import { reportNotificationFailure } from "./reporting";
import {
    claimDelivery,
    claimSchedule,
    enqueueNotification,
    finishDelivery,
    pruneNotifications,
} from "./repository/delivery";
import { largePurchases } from "./repository/spending";
import {
    type Channel,
    channels,
    type EventType,
    preferencesSchema,
} from "./schemas";
import { unseal } from "./secrets";
import {
    configuration,
    enabled,
    preference,
    readDigest,
    secretValue,
} from "./store";
import { type DeliveryResult, deliver } from "./transport";

const REPORTING_TIME_ZONE = "Australia/Perth";

const RENT_REMINDER_KEY_PATTERN = /^rent:(\d{4}-\d{2}-\d{2})(?::|$)/;

const SCHEDULE_RETRY_DELAY_MS = 300_000;

const PERSISTENCE_TIMEOUT_MS = 5_000;

const WORK_TIMEOUT_MS = 30_000;

const CLAIM_WINDOW_MS = 25_000;

const MAX_SCHEDULES_PER_RUN = 3;

const MAX_DELIVERIES_PER_RUN = 4;

type NotificationRun = {
    scheduled: number;
    processed: number;
    accepted: number;
    failed: number;
};

/**
 * Runs a bounded batch of notification scans and durable deliveries.
 *
 * @param signal - Cancellation from the job runner.
 * @param now - The reference time for scans and delivery eligibility.
 *
 * @returns Counts for scheduling, attempted delivery and provider outcomes.
 */
export const runNotifications = async (
    signal: AbortSignal,
    now: Date = new Date(),
): Promise<NotificationRun> => {
    const db = getDatabase();
    await queryRows(
        db,
        sql`update stash.notification_job set last_started_at=${now.toISOString()},status='running' where id=true`,
        signal,
    );

    // Stop taking new claims early enough to persist outcomes before the hosting deadline
    const workSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(WORK_TIMEOUT_MS),
    ]);
    const end = Date.now() + CLAIM_WINDOW_MS;
    let scheduled = 0;
    let accepted = 0;
    let failed = 0;
    let processed = 0;

    try {
        for (
            let i = 0;
            i < MAX_SCHEDULES_PER_RUN &&
            !workSignal.aborted &&
            Date.now() < end;
            i++
        ) {
            try {
                if (!(await scheduleOne(workSignal, now))) break;
                scheduled++;
            } catch (error) {
                reportNotificationFailure(error, {
                    stage: "schedule",
                    attempt: i + 1,
                    outcome: "failed",
                });
                failed++;
                break;
            }
        }

        for (
            let i = 0;
            i < MAX_DELIVERIES_PER_RUN &&
            !workSignal.aborted &&
            Date.now() < end;
            i++
        ) {
            const status = await deliverOne(workSignal, now);
            if (!status) break;
            processed++;
            if (status === "accepted") accepted++;
            if (status === "failed" || status === "uncertain") failed++;
        }

        if (!workSignal.aborted && Date.now() < end) await pruneNotifications();
        await queryRows(
            db,
            sql`update stash.notification_job set last_finished_at=${new Date().toISOString()},status=${failed ? "failed" : "complete"},processed=${processed},failures=${failed} where id=true`,
            AbortSignal.timeout(PERSISTENCE_TIMEOUT_MS),
        );

        return { scheduled, processed, accepted, failed };
    } catch (error) {
        reportNotificationFailure(error, {
            stage: "worker",
            outcome: "failed",
        });

        // Use a fresh deadline to retain the run failure after the worker signal expires
        try {
            await queryRows(
                db,
                sql`update stash.notification_job set last_finished_at=${new Date().toISOString()},status='failed',processed=${processed},failures=${failed + 1} where id=true`,
                AbortSignal.timeout(PERSISTENCE_TIMEOUT_MS),
            );
        } catch (persistenceError) {
            reportNotificationFailure(persistenceError, {
                stage: "persist_job",
                outcome: "failed",
            });
            throw new AggregateError(
                [error, persistenceError],
                "Notification worker and failure persistence failed",
            );
        }

        throw error;
    }
};

/**
 * Delivers one leased queue entry after rechecking current eligibility.
 *
 * @param signal - The worker's cancellation boundary.
 * @param now - The reference time for reminder freshness and eligibility.
 * @param transport - Optional provider transport for isolated tests.
 *
 * @returns The recorded outcome, or null when no delivery was available.
 */
export const deliverOne = async (
    signal: AbortSignal,
    now: Date,
    transport: typeof deliver = deliver,
): Promise<DeliveryResult["status"] | null> => {
    signal.throwIfAborted();
    const db = getDatabase();
    const row = await claimDelivery();
    if (!row) return null;

    let result: DeliveryResult;
    let stage = "configuration";
    let currentSubscription: string | null = null;
    const privateValues: string[] = [];

    try {
        // Recheck effective settings and retain sensitive values for diagnostic redaction
        const app = await configuration(signal);
        privateValues.push(...Object.values(app.secrets));
        stage = "preferences";
        const prefs = await preference(row.user, signal);
        privateValues.push(prefs.config.phone, prefs.webhook ?? "");
        const channel = z.enum(channels).parse(row.channel);

        // Queue entries can outlive permissions, preferences and the records that produced them
        stage = "eligibility";
        if (
            row.event === "pro_issue" &&
            !(await queryOne<{ id: string }>(
                db,
                sql`select u.id from stash."user" u join stash.user_role r on r."user"=u.id where u.id=${row.user} and r.role='admin'`,
                signal,
            ))
        ) {
            result = { status: "cancelled", code: "administrator_required" };
        } else if (
            !enabled(app.config, channel, row.event as EventType | "test") ||
            (row.event !== "test" &&
                !prefs.config[channel].includes(row.event as EventType))
        ) {
            result = { status: "cancelled", code: "notifications_disabled" };
        } else if (
            row.event === "rent_overdue" &&
            RENT_REMINDER_KEY_PATTERN.exec(row.dedupe_key)?.[1] !==
                calendarParts(now, prefs.config.timezone).date
        ) {
            // Today's scan owns the reminder so old queued days cannot arrive in a burst
            result = { status: "cancelled", code: "rent_reminder_expired" };
        } else if (
            row.event === "rent_overdue" &&
            !(await hasOverdueRent(row.user, {
                db,
                now,
                timezone: prefs.config.timezone,
                signal,
            }))
        ) {
            result = { status: "cancelled", code: "rent_no_longer_overdue" };
        } else if (
            row.event === "bill_due" &&
            !(await hasUpcomingPayments(
                row.user,
                calendarParts(now, prefs.config.timezone).date,
                prefs.config.billLeadDays,
                db,
                signal,
            ))
        ) {
            result = { status: "cancelled", code: "bill_reminders_disabled" };
        } else {
            stage = "destination";
            let recipient = "";
            let credential = "";

            if (channel === "email") {
                const user = await queryOne<{ email: string | null }>(
                    db,
                    sql`select email from stash."user" where id=${row.user}`,
                    signal,
                );
                if (!user) throw new Error("notification_user_missing");
                recipient = user?.email ?? "";
                credential = secretValue(app.secrets, "resendToken");
            } else if (channel === "sms") {
                recipient = prefs.config.phone;
                credential = secretValue(app.secrets, "twilioAuthToken");
            } else if (channel === "discord") {
                recipient = prefs.webhook
                    ? unseal(prefs.webhook, `discord:${row.user}`)
                    : "";
            } else {
                const device = row.device_id
                    ? await queryOne<{ subscription: string }>(
                          db,
                          sql`select subscription from stash.push_subscription where "user"=${row.user} and id=${row.device_id}`,
                          signal,
                      )
                    : null;
                currentSubscription = device?.subscription ?? null;
                recipient = currentSubscription
                    ? unseal(currentSubscription, `push:${row.user}`)
                    : "";
            }

            privateValues.push(recipient, credential);
            const payload = payloadSchema.parse(row.payload);
            privateValues.push(payload.title, payload.body, payload.path);
            stage = "transport";
            result = await transport(
                {
                    id: row.id,
                    attempt: row.attempts,
                    channel,
                    app: app.config,
                    payload,
                    recipient,
                    credential,
                    pushPrivateKey:
                        channel === "push"
                            ? secretValue(app.secrets, "vapidPrivateKey")
                            : undefined,
                },
                signal,
            );
        }
    } catch (error) {
        result = signal.aborted
            ? { status: "pending", code: "delivery_deferred", retrySeconds: 60 }
            : row.event === "pro_issue"
              ? {
                    status: "pending",
                    code: "pro_notification_deferred",
                    retrySeconds: 300,
                }
              : row.event === "rent_overdue"
                ? {
                      status: "pending",
                      code: "rent_status_unavailable",
                      retrySeconds: 300,
                  }
                : { status: "failed", code: "delivery_configuration_invalid" };
        reportNotificationFailure(
            error,
            {
                stage,
                deliveryId: row.id,
                channel: row.channel,
                event: row.event,
                attempt: row.attempts,
                outcome: result.status,
                retrySeconds: result.retrySeconds,
                retryScheduled: result.status === "pending" && row.attempts < 4,
            },
            privateValues,
        );
    }

    // A failed outcome write must retain its delivery identity without retrying the send
    stage = "persist_delivery";
    try {
        if (!row.lease_token) throw new Error("notification_lease_missing");
        await finishDelivery({
            id: row.id,
            lease: row.lease_token,
            status: result.status,
            code: result.code,
            provider: result.provider,
            retrySeconds:
                result.retrySeconds ?? 60 * Math.max(1, row.attempts) ** 2,
        });

        stage = "persist_device";
        if (row.device_id && currentSubscription) {
            if (result.expiredDevice) {
                const expiry = sql`delete from stash.push_subscription where id=${row.device_id} and "user"=${row.user} and subscription=${currentSubscription}`;
                const maintenanceSignal = AbortSignal.timeout(
                    PERSISTENCE_TIMEOUT_MS,
                );

                // Retry cleanup for the subscription used in this delivery, preserving replacements
                await queryRows(db, expiry, maintenanceSignal).catch(() =>
                    queryRows(db, expiry, maintenanceSignal),
                );
            } else if (result.status === "accepted")
                await queryRows(
                    db,
                    sql`update stash.push_subscription set last_used_at=${new Date().toISOString()} where id=${row.device_id} and "user"=${row.user} and subscription=${currentSubscription}`,
                    AbortSignal.timeout(PERSISTENCE_TIMEOUT_MS),
                );
        }
    } catch (error) {
        reportNotificationFailure(
            error,
            {
                stage,
                deliveryId: row.id,
                channel: row.channel,
                event: row.event,
                attempt: row.attempts,
                outcome: result.status,
                retryScheduled: false,
            },
            privateValues,
        );
        if (stage === "persist_delivery") throw error;
    }

    return result.status;
};

/** Claims and scans one user's schedule, leaving a retry time when the scan fails. */
const scheduleOne = async (
    signal: AbortSignal,
    now: Date,
): Promise<boolean> => {
    signal.throwIfAborted();
    const db = getDatabase();
    const row = await claimSchedule();
    if (!row) return false;

    try {
        const app = await configuration(signal);
        const prefs = preferencesSchema.parse(row.config);

        // Use the local calendar for delivery eligibility and the ledger calendar for purchase dates
        const local = calendarParts(now, prefs.timezone);
        const reporting = calendarParts(now, REPORTING_TIME_ZONE);
        const yesterday = new Date(`${reporting.date}T12:00:00Z`);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const priorDay = yesterday.toISOString().slice(0, 10);

        /** Selects providers allowed by both the instance and the user's preferences. */
        const selected = (event: EventType): Channel[] =>
            channels.filter(
                (channel) =>
                    enabled(app.config, channel, event) &&
                    prefs[channel].includes(event),
            );

        if (!app.config.applicationUrl || local.hour < app.config.digestHour)
            return true;

        // Schedule a digest only once the period is complete in the reporting calendar
        const digestChannels = selected("monthly_digest");
        if (
            digestChannels.length &&
            local.day >= app.config.digestDay &&
            priorMonth(local.date) <= priorMonth(reporting.date)
        ) {
            const month = priorMonth(local.date);
            const existing = await queryRows<{
                channel: string;
                device_id: string | null;
            }>(
                db,
                sql`select channel,device_id from stash.notification_delivery where "user"=${row.user} and event='monthly_digest' and dedupe_key like ${`digest:${month}%`} limit 50`,
                signal,
            );

            // New devices join the next month's digest after a channel has already received this one
            const missing = digestChannels.filter(
                (channel) =>
                    !(existing ?? []).some(
                        (entry) => entry.channel === channel,
                    ),
            );

            if (missing.length) {
                const digest = await readDigest(row.user, month, signal);
                await enqueue(
                    row.user,
                    "monthly_digest",
                    `digest:${month}`,
                    {
                        title: "Your month in focus",
                        body: "Your monthly wealth and spending review is ready.",
                        path: "/dashboard",
                        digest,
                    },
                    missing,
                    signal,
                );
            }
        }

        // Purchases before notifications were enabled do not generate catch-up alerts
        const purchaseChannels = selected("large_purchase");
        if (
            purchaseChannels.length &&
            priorDay >=
                calendarParts(new Date(row.enabled_at), REPORTING_TIME_ZONE)
                    .date
        ) {
            const summary = await largePurchases(
                row.user,
                priorDay,
                prefs.largePurchaseAmount,
                signal,
            );
            if (summary.count)
                await enqueue(
                    row.user,
                    "large_purchase",
                    `purchases:${priorDay}`,
                    {
                        title: "Large purchases to review",
                        body: "There are new purchases above your chosen amount. Open Stash to review them.",
                        path: "/transactions",
                    },
                    purchaseChannels,
                    signal,
                );
        }

        const billChannels = selected("bill_due");
        if (billChannels.length) {
            const payments = await upcomingPayments(
                row.user,
                local.date,
                prefs.billLeadDays,
                db,
                signal,
            );

            if (payments.length) {
                // Open Budget if any notified item is hidden from the bills calendar
                const destination: { label: string; path: Payload["path"] } =
                    payments.some(
                        (payment) =>
                            payment.entry.showInBillsCalendar === false,
                    )
                        ? { label: "Budget", path: "/budget" }
                        : { label: "Bills", path: "/bills" };

                // Tell recipients when weekends or holidays can affect bank processing
                const location = await getInstanceConfig();
                const affected = [
                    ...new Set(payments.map((payment) => payment.date)),
                ]
                    .map((date) => paymentDay(date, location))
                    .find((day) => day && (day.weekend || day.holidays.length));
                await enqueue(
                    row.user,
                    "bill_due",
                    `bills:${local.date}`,
                    {
                        title: "Payments coming up",
                        body: affected
                            ? `A planned payment on ${affected.date} falls on a weekend or public/bank holiday. The next business day is ${affected.nextBusinessDay}. Bank processing may vary. Open ${destination.label} for details.`
                            : `You have planned payments coming up. Check ${destination.label} for dates and amounts.`,
                        path: destination.path,
                    },
                    billChannels,
                    signal,
                );
            }
        }

        const rentalChannels = selected("rent_overdue");
        if (rentalChannels.length) {
            const rentals = await readRentalPaymentStatuses(row.user, {
                db,
                now,
                timezone: prefs.timezone,
                signal,
            });
            if (rentals.some((rental) => rental.status === "overdue"))
                await enqueue(
                    row.user,
                    "rent_overdue",
                    `rent:${local.date}`,
                    {
                        title: "Rent payments to review",
                        body: "Scheduled rent is not fully covered by matched, settled payments. Review the due dates, receipts and any reversals in Stash.",
                        path: "/income?section=rental",
                    },
                    rentalChannels,
                    signal,
                );
        }

        return true;
    } catch (error) {
        // Persist a bounded retry time even if the scan's own signal is already aborted
        try {
            await queryRows(
                db,
                sql`update stash.notification_preference set next_scan_at=${new Date(now.getTime() + SCHEDULE_RETRY_DELAY_MS).toISOString()} where "user"=${row.user}`,
                AbortSignal.timeout(PERSISTENCE_TIMEOUT_MS),
            );
        } catch (retryError) {
            throw new AggregateError(
                [error, retryError],
                "Notification scheduling and retry persistence failed",
            );
        }

        throw error;
    }
};

/** Checks whether a rent reminder is still backed by settled payment data. */
const hasOverdueRent = async (
    user: string,
    options: Parameters<typeof readRentalPaymentStatuses>[1],
): Promise<boolean> => {
    const rentals = await readRentalPaymentStatuses(user, options);
    if (rentals.some((rental) => rental.status === "overdue")) return true;

    // A reconciliation that requires review cannot confirm the reminder is stale
    if (rentals.some((rental) => rental.status === "review"))
        throw new Error("rent_requires_review");

    return false;
};

/** Rechecks payment opt-in at delivery even for items hidden from the bills calendar. */
const hasUpcomingPayments = async (
    userId: string,
    localDate: string,
    billLeadDays: number,
    db: DatabaseClient,
    signal: AbortSignal,
): Promise<boolean> =>
    (await upcomingPayments(userId, localDate, billLeadDays, db, signal))
        .length > 0;

/** Projects opted-in budget entries across the user's reminder window. */
const upcomingPayments = async (
    userId: string,
    localDate: string,
    billLeadDays: number,
    db: DatabaseClient,
    signal: AbortSignal,
): Promise<ReturnType<typeof planOccurrences>> => {
    const plan = await readBudgetPlan(userId, localDate, db, signal);
    const end = new Date(`${localDate}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + billLeadDays);

    return planOccurrences(
        plan.entries.filter((entry) => entry.notifyUpcomingPayments === true),
        localDate,
        end.toISOString().slice(0, 10),
    );
};

/** Queues one delivery per selected provider or registered push device. */
const enqueue = async (
    userId: string,
    event: EventType,
    key: string,
    payload: Payload,
    selected: Channel[],
    signal: AbortSignal,
): Promise<void> => {
    const db = getDatabase();
    for (const channel of selected) {
        signal.throwIfAborted();
        const devices =
            channel === "push"
                ? await queryRows<{ id: string }>(
                      db,
                      sql`select id from stash.push_subscription where "user"=${userId} limit 10`,
                      signal,
                  )
                : [null];

        // Include the device in the deduplication key so each browser can receive the reminder
        for (const device of devices ?? []) {
            signal.throwIfAborted();
            await enqueueNotification({
                user: userId,
                channel,
                event,
                key: `${key}${device ? `:${device.id}` : ""}`,
                payload,
                device: device?.id,
            });
        }
    }
};
