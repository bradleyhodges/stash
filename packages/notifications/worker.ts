import "server-only";
import {
    createSupabaseServiceClient,
    type SupabaseClient,
} from "@repo/database";
import { readBudgetPlan } from "@repo/database/budget/read";
import { planOccurrences } from "@repo/database/budget/schedule";
import { readRentalPaymentStatuses } from "@repo/database/income/rental-payment-read";
import { z } from "zod/v4";
import { calendarParts, priorMonth } from "./digest";
import { type Payload, payloadSchema } from "./message";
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
    check,
    configuration,
    enabled,
    preference,
    readDigest,
    secretValue,
    timeout,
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
    db: SupabaseClient,
    signal: AbortSignal,
) {
    const plan = await readBudgetPlan(userId, localDate, db, signal);
    const end = new Date(`${localDate}T12:00:00Z`);
    end.setUTCDate(end.getUTCDate() + billLeadDays);
    return (
        planOccurrences(
            plan.entries.filter(
                (entry) => entry.notifyUpcomingPayments === true,
            ),
            localDate,
            end.toISOString().slice(0, 10),
        ).length > 0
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
    const db = await createSupabaseServiceClient();
    for (const channel of selected) {
        signal.throwIfAborted();
        const devices =
            channel === "push"
                ? check(
                      await db
                          .from("push_subscription")
                          .select("id")
                          .eq("user", userId)
                          .limit(10)
                          .abortSignal(signal),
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
    const db = await createSupabaseServiceClient();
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
                    enabled(app.config, channel) &&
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
            const existing = check(
                await db
                    .from("notification_delivery")
                    .select("channel,device_id")
                    .eq("user", row.user)
                    .eq("event", "monthly_digest")
                    .like("dedupe_key", `digest:${month}%`)
                    .limit(50)
                    .abortSignal(signal),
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
            if (
                await hasUpcomingPayments(
                    row.user,
                    local.date,
                    prefs.billLeadDays,
                    db,
                    signal,
                )
            )
                await enqueue(
                    row.user,
                    "bill_due",
                    `bills:${local.date}`,
                    {
                        title: "Payments coming up",
                        body: "You have planned payments coming up. Check your budget for dates and amounts.",
                        path: "/budget",
                    },
                    billChannels,
                    signal,
                );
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
        check(
            await db
                .from("notification_preference")
                .update({
                    next_scan_at: new Date(
                        now.getTime() + 300000,
                    ).toISOString(),
                })
                .eq("user", row.user)
                .abortSignal(AbortSignal.timeout(5000)),
        );
        throw error;
    }
}
async function deliverOne(signal: AbortSignal, now: Date) {
    signal.throwIfAborted();
    const db = await createSupabaseServiceClient();
    const row = await claimDelivery();
    if (!row) return null;
    let result: DeliveryResult;
    try {
        const app = await configuration(signal);
        const prefs = await preference(row.user, signal);
        const channel = z.enum(channels).parse(row.channel);
        if (
            !enabled(app.config, channel) ||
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
            let recipient = "",
                credential = "";
            if (channel === "email") {
                const user = check(
                    await db
                        .from("User")
                        .select("email")
                        .eq("id", row.user)
                        .abortSignal(signal)
                        .single(),
                );
                recipient = user?.email ?? "";
                credential =
                    secretValue(app.secrets, "resendToken") ||
                    process.env.RESEND_TOKEN ||
                    "";
            } else if (channel === "sms") {
                recipient = prefs.config.phone;
                credential = secretValue(app.secrets, "twilioAuthToken");
            } else if (channel === "discord") {
                recipient = prefs.webhook
                    ? unseal(prefs.webhook, `discord:${row.user}`)
                    : "";
            } else {
                const device = row.device_id
                    ? check(
                          await db
                              .from("push_subscription")
                              .select("subscription")
                              .eq("user", row.user)
                              .eq("id", row.device_id)
                              .abortSignal(signal)
                              .maybeSingle(),
                      )
                    : null;
                recipient = device
                    ? unseal(device.subscription, `push:${row.user}`)
                    : "";
            }
            result = await deliver(
                {
                    id: row.id,
                    channel,
                    app: app.config,
                    payload: payloadSchema.parse(row.payload),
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
    } catch {
        result = signal.aborted
            ? { status: "pending", code: "delivery_deferred", retrySeconds: 60 }
            : row.event === "rent_overdue"
              ? {
                    status: "pending",
                    code: "rent_status_unavailable",
                    retrySeconds: 300,
                }
              : { status: "failed", code: "delivery_configuration_invalid" };
    }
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
    if (row.device_id) {
        if (result.expiredDevice)
            check(
                await db
                    .from("push_subscription")
                    .delete()
                    .eq("id", row.device_id)
                    .eq("user", row.user)
                    .abortSignal(timeout()),
            );
        else if (result.status === "accepted")
            check(
                await db
                    .from("push_subscription")
                    .update({ last_used_at: new Date().toISOString() })
                    .eq("id", row.device_id)
                    .eq("user", row.user)
                    .abortSignal(timeout()),
            );
    }
    return result.status;
}
/** Bounded work, durable claims and provider acceptance logs; ordinary page loads never send. */
export async function runNotifications(signal: AbortSignal, now = new Date()) {
    const db = await createSupabaseServiceClient();
    check(
        await db
            .from("notification_job")
            .update({ last_started_at: now.toISOString(), status: "running" })
            .eq("id", true)
            .abortSignal(signal),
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
            } catch {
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
        check(
            await db
                .from("notification_job")
                .update({
                    last_finished_at: new Date().toISOString(),
                    status: failed ? "failed" : "complete",
                    processed,
                    failures: failed,
                })
                .eq("id", true)
                .abortSignal(AbortSignal.timeout(5000)),
        );
        return { scheduled, processed, accepted, failed };
    } catch (error) {
        check(
            await db
                .from("notification_job")
                .update({
                    last_finished_at: new Date().toISOString(),
                    status: "failed",
                    processed,
                    failures: failed + 1,
                })
                .eq("id", true)
                .abortSignal(AbortSignal.timeout(5000)),
        );
        throw error;
    }
}
