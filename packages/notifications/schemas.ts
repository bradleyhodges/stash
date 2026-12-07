import { instanceConfigFields } from "@repo/database/instance-config/schema";
import { ulidSchema } from "@repo/shared/records/identifiers";
import { z } from "zod/v4";

export { CHANNELS as channels, EVENT_LABELS as eventLabels, EVENTS as events };

const CHANNELS = ["email", "push", "discord", "sms"] as const;

export type Channel = (typeof CHANNELS)[number];

const EVENTS = [
    "monthly_digest",
    "bill_due",
    "large_purchase",
    "rent_overdue",
    "pro_issue",
] as const;

export type EventType = (typeof EVENTS)[number];

const EVENT_LABELS: Record<EventType, string> = {
    monthly_digest: "Monthly digest",
    bill_due: "Upcoming bills",
    large_purchase: "Large purchases",
    rent_overdue: "Missed rent",
    pro_issue: "Stash Pro issues",
};

const timeZoneSchema = z
    .string()
    .max(100)
    .refine((value) => {
        // Intl accepts the same time zones the delivery scheduler can use
        try {
            new Intl.DateTimeFormat("en", { timeZone: value });

            return true;
        } catch {
            return false;
        }
    }, "Choose an IANA time zone, such as Australia/Perth");

const phoneSchema = z
    .string()
    .regex(
        /^\+[1-9]\d{7,14}$/,
        "Use international format, such as +61412345678",
    );

const discordIdSchema = z.union([
    z.literal(""),
    z.string().regex(/^\d{15,22}$/, "Use a Discord role or thread ID"),
]);

const eventSelectionSchema = z
    .array(z.enum(EVENTS))
    .max(EVENTS.length)
    .refine((value) => new Set(value).size === value.length)
    .default([]);

export const discordUrl = z
    .string()
    .max(300)
    .regex(
        /^https:\/\/discord\.com\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_-]{30,200}$/,
        "Use a Discord channel webhook URL",
    );

/** Fixed push-provider hosts prevent user-supplied subscription URLs becoming SSRF targets. */
export const pushEndpoint = z
    .url()
    .max(2048)
    .refine((value) => {
        const url = new URL(value);

        return (
            url.protocol === "https:" &&
            !url.port &&
            !url.username &&
            !url.password &&
            (url.hostname === "fcm.googleapis.com" ||
                url.hostname === "updates.push.services.mozilla.com" ||
                url.hostname === "web.push.apple.com" ||
                url.hostname.endsWith(".notify.windows.com"))
        );
    }, "This browser's push service is not supported");

export const subscriptionSchema = z.strictObject({
    endpoint: pushEndpoint,
    keys: z.strictObject({
        p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
        auth: z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/),
    }),
});

export const settingsSchema = z.strictObject({
    title: z.string().trim().min(1).max(60).default("Stash"),
    applicationUrl: instanceConfigFields.shape.instance_url,
    timezone: timeZoneSchema.default("Australia/Perth"),
    digestEnabled: z.boolean().default(false),
    digestDay: z.number().int().min(1).max(28).default(2),
    digestHour: z.number().int().min(0).max(23).default(9),
    emailEnabled: z.boolean().default(false),
    pushEnabled: z.boolean().default(false),
    discordEnabled: z.boolean().default(false),
    discordUsername: z.string().trim().max(80).default(""),
    discordAvatarUrl: instanceConfigFields.shape.notify_discord_bot_avatar_url,
    discordUseMentions: z.boolean().default(false),
    discordRoleId: discordIdSchema.default(""),
    discordThreadId: discordIdSchema.default(""),
    smsEnabled: z.boolean().default(false),
    emailFrom: z.union([z.literal(""), z.email().max(254)]).default(""),
    twilioAccountSid: z
        .union([z.literal(""), z.string().regex(/^AC[0-9a-fA-F]{32}$/)])
        .default(""),
    twilioFrom: z.union([z.literal(""), phoneSchema]).default(""),
    vapidSubject: z
        .union([
            z.literal(""),
            z
                .string()
                .regex(/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/)
                .max(260),
        ])
        .default(""),
    vapidPublicKey: z.string().max(100).default(""),
});

export type ApplicationSettings = z.infer<typeof settingsSchema>;

export const preferencesSchema = z
    .strictObject({
        email: eventSelectionSchema,
        push: eventSelectionSchema,
        discord: eventSelectionSchema.refine(
            (value) => !value.includes("monthly_digest"),
        ),
        sms: eventSelectionSchema.refine(
            (value) => !value.includes("monthly_digest"),
        ),
        phone: z.union([z.literal(""), phoneSchema]).default(""),
        timezone: timeZoneSchema.default("Australia/Perth"),
        largePurchaseAmount: z.number().min(1).max(10000000).default(500),
        billLeadDays: z.number().int().min(0).max(14).default(3),
    })
    .refine((value) => !value.sms.length || !!value.phone, {
        message: "Add your mobile number before enabling SMS",
        path: ["phone"],
    });

export type NotificationPreferences = z.infer<typeof preferencesSchema>;

export const notificationCommand = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("preferences"),
        version: z.number().int().nonnegative(),
        preferences: preferencesSchema,
        discordWebhook: z.union([z.literal(""), discordUrl]).optional(),
    }),
    z.strictObject({
        action: z.literal("subscribe"),
        label: z.string().trim().min(1).max(80),
        subscription: subscriptionSchema,
    }),
    z.strictObject({ action: z.literal("unsubscribe"), id: ulidSchema }),
    z.strictObject({ action: z.literal("test"), channel: z.enum(CHANNELS) }),
]);

export const adminCommand = z.discriminatedUnion("action", [
    z.strictObject({
        action: z.literal("settings"),
        version: z.number().int().nonnegative(),
        settings: settingsSchema,
        resendToken: z
            .union([
                z.literal(""),
                z.string().regex(/^re_[A-Za-z0-9_-]{10,200}$/),
            ])
            .optional(),
        twilioAuthToken: z
            .union([z.literal(""), z.string().regex(/^[0-9a-fA-F]{32}$/)])
            .optional(),
    }),
    z.strictObject({
        action: z.literal("role"),
        userId: z.string().min(1).max(128),
        role: z.enum(["admin", "user"]),
    }),
    z.strictObject({ action: z.literal("generate_push_keys") }),
]);
