import { ulidSchema } from "@repo/database/records/identifiers";
import { z } from "zod/v4";

export const channels = ["email", "push", "discord", "sms"] as const;
export type Channel = (typeof channels)[number];
export const events = ["monthly_digest", "bill_due", "large_purchase"] as const;
export type EventType = (typeof events)[number];
export const eventLabels: Record<EventType, string> = {
    monthly_digest: "Monthly digest",
    bill_due: "Upcoming bills",
    large_purchase: "Large purchases",
};
export const timezone = z
    .string()
    .max(100)
    .refine((value) => {
        try {
            new Intl.DateTimeFormat("en", { timeZone: value });
            return true;
        } catch {
            return false;
        }
    }, "Choose an IANA time zone, such as Australia/Perth");
const phone = z
    .string()
    .regex(
        /^\+[1-9]\d{7,14}$/,
        "Use international format, such as +61412345678",
    );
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
export const subscriptionSchema = z
    .object({
        endpoint: pushEndpoint,
        keys: z
            .object({
                p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
                auth: z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/),
            })
            .strict(),
    })
    .strict();
export const settingsSchema = z
    .object({
        title: z.string().trim().min(1).max(60).default("Stash"),
        applicationUrl: z
            .union([
                z.literal(""),
                z
                    .url()
                    .max(500)
                    .refine((value) => {
                        const url = new URL(value);
                        return (
                            (url.protocol === "https:" ||
                                (url.protocol === "http:" &&
                                    (url.hostname === "localhost" ||
                                        url.hostname.endsWith(
                                            ".localhost",
                                        )))) &&
                            !url.username &&
                            !url.password &&
                            url.pathname === "/" &&
                            !url.search &&
                            !url.hash
                        );
                    }, "Use the application's HTTPS origin without a path"),
            ])
            .default(""),
        timezone: timezone.default("Australia/Perth"),
        digestDay: z.number().int().min(1).max(28).default(2),
        digestHour: z.number().int().min(0).max(23).default(9),
        emailEnabled: z.boolean().default(false),
        pushEnabled: z.boolean().default(false),
        discordEnabled: z.boolean().default(false),
        smsEnabled: z.boolean().default(false),
        emailFrom: z.union([z.literal(""), z.email().max(254)]).default(""),
        twilioAccountSid: z
            .union([z.literal(""), z.string().regex(/^AC[0-9a-fA-F]{32}$/)])
            .default(""),
        twilioFrom: z.union([z.literal(""), phone]).default(""),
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
    })
    .strict();
export type ApplicationSettings = z.infer<typeof settingsSchema>;
const selection = z
    .array(z.enum(events))
    .max(3)
    .refine((value) => new Set(value).size === value.length)
    .default([]);
export const preferencesSchema = z
    .object({
        email: selection,
        push: selection,
        discord: selection.refine((value) => !value.includes("monthly_digest")),
        sms: selection.refine((value) => !value.includes("monthly_digest")),
        phone: z.union([z.literal(""), phone]).default(""),
        timezone: timezone.default("Australia/Perth"),
        largePurchaseAmount: z.number().min(1).max(10000000).default(500),
        billLeadDays: z.number().int().min(0).max(14).default(3),
    })
    .strict()
    .refine((value) => !value.sms.length || !!value.phone, {
        message: "Add your mobile number before enabling SMS",
        path: ["phone"],
    });
export type NotificationPreferences = z.infer<typeof preferencesSchema>;
export const notificationCommand = z.discriminatedUnion("action", [
    z
        .object({
            action: z.literal("preferences"),
            version: z.number().int().nonnegative(),
            preferences: preferencesSchema,
            discordWebhook: z.union([z.literal(""), discordUrl]).optional(),
        })
        .strict(),
    z
        .object({
            action: z.literal("subscribe"),
            label: z.string().trim().min(1).max(80),
            subscription: subscriptionSchema,
        })
        .strict(),
    z.object({ action: z.literal("unsubscribe"), id: ulidSchema }).strict(),
    z.object({ action: z.literal("test"), channel: z.enum(channels) }).strict(),
]);
export const adminCommand = z.discriminatedUnion("action", [
    z
        .object({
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
        })
        .strict(),
    z
        .object({
            action: z.literal("role"),
            userId: z.string().min(1).max(128),
            role: z.enum(["admin", "user"]),
        })
        .strict(),
    z.object({ action: z.literal("generate_push_keys") }).strict(),
]);
