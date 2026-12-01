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

async function hasOverdueRent(
    user: string,
    options: Parameters<typeof readRentalPaymentStatuses>[1],
) {
    const rentals = await readRentalPaymentStatuses(user, options);
    if (rentals.some((rental) => rental.status === "overdue")) return true;
    if (rentals.some((rental) => rental.status === "review"))
        throw new Error("rent_requires_review");

    return false;
}

/** Recheck opt-in at delivery time; calendar visibility does not control reminders. */
async function hasUpcomingPayments(
    userId: string,
    localDate: string,
    billLeadDays: number,
    db: DatabaseClient,
    signal: AbortSignal,
) {
    return (
        (await upcomingPayments(userId, localDate, billLeadDays, db, signal))
            .length > 0
    );
}

async function upcomingPayments(
    userId: string,
    localDate: string,
    billLeadDays: number,
    db: DatabaseClient,
    signal: AbortSignal,
) {
    const plan = await readBudgetPlan(userId, localDate, db, signal);
    const end = new Date(`${localDate}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + billLeadDays);

    return planOccurrences(
        plan.entries.filter((entry) => entry.notifyUpcomingPayments === true),
        localDate,
        end.toISOString().slice(0, 10),
    );
}

async function enqueue(
    userId: string,
    event: EventType,
    key: string,
    payload: Payload,
    selected: Channel[],
    signal: AbortSignal,
) {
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
}
async function scheduleOne(signal: AbortSignal, now: Date) {
    signal.throwIfAborted();
    const db = getDatabase();
    const row = await claimSchedule();
    if (!row) return false;
    try {
        const app = await configuration(signal);
        const prefs = preferencesSchema.parse(row.config);
        const local = calendarParts(now, prefs.timezone);
        const reporting = calendarParts(now, "Australia/Perth");
        const yesterday = new Date(`${reporting.date}T12:00:00Z`);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const priorDay = yesterday.toISOString().slice(0, 10);
        const selected = (event: EventType) =>
            channels.filter(
                (channel) =>
                    enabled(app.config, channel, event) &&
                    prefs[channel].includes(event),
            );
        if (!app.config.applicationUrl || local.hour < app.config.digestHour)
            return true;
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
            // One digest per selected channel/month. New device subscriptions take effect next month.
            const missing = digestChannels.filter(
                (c) => !(existing ?? []).some((x) => x.channel === c),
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
        const purchaseChannels = selected("large_purchase");
        if (
            purchaseChannels.length &&
            priorDay >=
                calendarParts(new Date(row.enabled_at), "Australia/Perth").date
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
                const destination: { label: string; path: Payload["path"] } =
                    payments.some(
                        (payment) =>
                            payment.entry.showInBillsCalendar === false,
                    )
                        ? { label: "Budget", path: "/budget" }
                        : { label: "Bills", path: "/bills" };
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
        try {
            await queryRows(
                db,
                sql`update stash.notification_preference set next_scan_at=${new Date(now.getTime() + 300000).toISOString()} where "user"=${row.user}`,
                AbortSignal.timeout(5000),
            );
        } catch (retryError) {
            throw new AggregateError(
                [error, retryError],
                "Notification scheduling and retry persistence failed",
            );
        }
        throw error;
    }
}
/** Deliver one durable claim; injected transport is reserved for isolated tests. */
export const deliverOne = async (
    signal: AbortSignal,
    now: Date,
    transport: typeof deliver = deliver,
) => {
    signal.throwIfAborted();
    const db = getDatabase();
    const row = await claimDelivery();
    if (!row) return null;
    let result: DeliveryResult;
    let stage = "configuration";
    let currentSubscription: string | null = null;
    const privateValues: string[] = [];
    try {
        const app = await configuration(signal);
        privateValues.push(...Object.values(app.secrets));
        stage = "preferences";
        const prefs = await preference(row.user, signal);
        privateValues.push(prefs.config.phone, prefs.webhook ?? "");
        const channel = z.enum(channels).parse(row.channel);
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
            /^rent:(\d{4}-\d{2}-\d{2})(?::|$)/.exec(row.dedupe_key)?.[1] !==
                calendarParts(now, prefs.config.timezone).date
        ) {
            // Today's scan owns today's reminder; old queued days must not arrive in a burst.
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
            let recipient = "",
                credential = "";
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
    // A failed outcome write must retain its delivery identity without retrying the send.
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
                const maintenanceSignal = AbortSignal.timeout(5000);

                // Retry cleanup for the subscription used in this delivery, preserving replacements.
                await queryRows(db, expiry, maintenanceSignal).catch(() =>
                    queryRows(db, expiry, maintenanceSignal),
                );
            } else if (result.status === "accepted")
                await queryRows(
                    db,
                    sql`update stash.push_subscription set last_used_at=${new Date().toISOString()} where id=${row.device_id} and "user"=${row.user} and subscription=${currentSubscription}`,
                    AbortSignal.timeout(5000),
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
/** Bounded work, durable claims and provider acceptance logs; ordinary page loads never send. */
export async function runNotifications(signal: AbortSignal, now = new Date()) {
    const db = getDatabase();
    await queryRows(
        db,
        sql`update stash.notification_job set last_started_at=${now.toISOString()},status='running' where id=true`,
        signal,
    );
    // Reserve time to persist delivery outcomes before the hosting deadline.
    const workSignal = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    const end = Date.now() + 25000;
    let scheduled = 0,
        accepted = 0,
        failed = 0,
        processed = 0;
    try {
        for (let i = 0; i < 3 && !workSignal.aborted && Date.now() < end; i++) {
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
        for (let i = 0; i < 4 && !workSignal.aborted && Date.now() < end; i++) {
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
            AbortSignal.timeout(5000),
        );

        return { scheduled, processed, accepted, failed };
    } catch (error) {
        reportNotificationFailure(error, {
            stage: "worker",
            outcome: "failed",
        });
        try {
            await queryRows(
                db,
                sql`update stash.notification_job set last_finished_at=${new Date().toISOString()},status='failed',processed=${processed},failures=${failed + 1} where id=true`,
                AbortSignal.timeout(5000),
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
}
