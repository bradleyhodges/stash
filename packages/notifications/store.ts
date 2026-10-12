import "server-only";
import { createHash } from "node:crypto";
import { createSupabaseServiceClient } from "@repo/database";
import { queryTimeout } from "@repo/database/query";
import webpush from "web-push";
import { z } from "zod/v4";
import { NotificationError } from "./errors";
import { enqueueNotification } from "./repository/delivery";
import { buildDigest } from "./repository/digest";
import { saveAdmin, saveUser } from "./repository/settings";
import {
    type adminCommand,
    type Channel,
    type notificationCommand,
    preferencesSchema,
    settingsSchema,
} from "./schemas";
import { encryptionReady, seal, unseal } from "./secrets";

export { NotificationError } from "./errors";

const safeErrors = new Set([
    "Administrator access required",
    "Keep at least one administrator",
    "User is unavailable",
    "Too many settings changes",
    "Settings changed. Reload before saving",
    "This browser is registered to another account. Remove its subscription first",
    "Remove a device before adding another",
    "Wait ten minutes before sending another test",
]);
export function check<T>(result: {
    data: T;
    error: { code?: string; message: string } | null;
}): T {
    if (result.error) {
        if (safeErrors.has(result.error.message))
            throw new NotificationError(
                result.error.message,
                result.error.code === "42501" ? 403 : 409,
            );
        throw new Error(
            `notification_database_${result.error.code ?? "unavailable"}`,
        );
    }
    return result.data;
}
export const timeout = queryTimeout;
export async function roleFor(userId: string): Promise<"admin" | "user"> {
    const db = await createSupabaseServiceClient();
    const row = check(
        await db
            .from("user_role")
            .select("role")
            .eq("user", userId)
            .abortSignal(timeout())
            .maybeSingle(),
    );
    return row?.role === "admin" ? "admin" : "user";
}
export async function requireAdmin(userId: string) {
    if ((await roleFor(userId)) !== "admin")
        throw new NotificationError("Administrator access required", 403);
}
export async function configuration(signal?: AbortSignal) {
    const db = await createSupabaseServiceClient();
    const row = check(
        await db
            .from("application_settings")
            .select("config,secrets,version,updated_at")
            .eq("id", true)
            .abortSignal(timeout(signal))
            .single(),
    );
    if (!row) throw new Error("notification_settings_missing");
    return {
        ...row,
        config: settingsSchema.parse(row.config),
        secrets: z.record(z.string(), z.string()).parse(row.secrets),
    };
}
export function enabled(
    config: z.infer<typeof settingsSchema>,
    channel: Channel,
) {
    return config[`${channel}Enabled`];
}
export function secretValue(secrets: Record<string, string>, name: string) {
    return secrets[name] ? unseal(secrets[name], `application:${name}`) : "";
}
export async function preference(userId: string, signal?: AbortSignal) {
    const db = await createSupabaseServiceClient();
    const row = check(
        await db
            .from("notification_preference")
            .select("*")
            .eq("user", userId)
            .abortSignal(timeout(signal))
            .maybeSingle(),
    );
    return {
        version: row?.version ?? 0,
        config: preferencesSchema.parse(row?.config ?? {}),
        webhook: row?.discord_webhook ?? null,
    };
}
export async function readUserSettings(userId: string) {
    const db = await createSupabaseServiceClient();
    const [app, prefs, devices, history, role] = await Promise.all([
        configuration(),
        preference(userId),
        db
            .from("push_subscription")
            .select("id,label,created_at,last_used_at,endpoint_hash")
            .eq("user", userId)
            .order("created_at")
            .limit(10)
            .abortSignal(timeout())
            .then(check),
        db
            .from("notification_delivery")
            .select(
                "id,channel,event,status,error_code,created_at,completed_at",
            )
            .eq("user", userId)
            .order("created_at", { ascending: false })
            .limit(30)
            .abortSignal(timeout())
            .then(check),
        roleFor(userId),
    ]);
    return {
        version: prefs.version,
        preferences: prefs.version
            ? prefs.config
            : { ...prefs.config, timezone: app.config.timezone },
        discordConfigured: !!prefs.webhook,
        devices,
        history,
        role,
        providers: {
            email: app.config.emailEnabled,
            push: app.config.pushEnabled,
            discord: app.config.discordEnabled,
            sms: app.config.smsEnabled,
        },
        vapidPublicKey: app.config.pushEnabled ? app.config.vapidPublicKey : "",
        digestDay: app.config.digestDay,
        digestHour: app.config.digestHour,
    };
}
export async function readAdminSettings(userId: string, page = 1) {
    await requireAdmin(userId);
    const db = await createSupabaseServiceClient();
    const [app, users, history, audit, job] = await Promise.all([
        configuration(),
        db
            .from("User")
            .select("id,username,name,email", { count: "exact" })
            .order("id")
            .range((page - 1) * 50, page * 50 - 1)
            .abortSignal(timeout()),
        db
            .from("notification_delivery")
            .select(
                "id,channel,event,status,error_code,created_at,completed_at",
            )
            .order("created_at", { ascending: false })
            .limit(50)
            .abortSignal(timeout())
            .then(check),
        db
            .from("application_audit")
            .select("id,action,created_at")
            .order("created_at", { ascending: false })
            .limit(30)
            .abortSignal(timeout())
            .then(check),
        db
            .from("notification_job")
            .select(
                "failures,last_finished_at,last_started_at,processed,status",
            )
            .eq("id", true)
            .abortSignal(timeout())
            .single()
            .then(check),
    ]);
    const people = check(users) ?? [];
    const roles = people.length
        ? check(
              await db
                  .from("user_role")
                  .select("user,role")
                  .in(
                      "user",
                      people.map((user) => user.id),
                  )
                  .abortSignal(timeout()),
          )
        : [];
    return {
        version: app.version,
        settings: app.config,
        updatedAt: app.updated_at,
        credentials: {
            resend: !!app.secrets.resendToken || !!process.env.RESEND_TOKEN,
            twilio: !!app.secrets.twilioAuthToken,
            push: !!app.secrets.vapidPrivateKey,
        },
        encryptionReady: encryptionReady(),
        users: people.map((u) => ({
            ...u,
            role: (roles ?? []).some(
                (r) => r.user === u.id && r.role === "admin",
            )
                ? ("admin" as const)
                : ("user" as const),
        })),
        userCount: users.count ?? 0,
        page,
        history,
        audit,
        job,
    };
}
export async function updateAdminSettings(
    userId: string,
    input: z.infer<typeof adminCommand>,
) {
    await requireAdmin(userId);
    if (input.action === "role") {
        await saveAdmin(userId, input);
        return;
    }
    const app = await configuration();
    const secrets = { ...app.secrets };
    let config = app.config;
    if (input.action === "generate_push_keys") {
        if (secrets.vapidPrivateKey)
            throw new NotificationError(
                "Push keys already exist. Keep them to preserve registered devices",
                409,
            );
        const keys = webpush.generateVAPIDKeys();
        secrets.vapidPrivateKey = seal(
            keys.privateKey,
            "application:vapidPrivateKey",
        );
        config = { ...config, vapidPublicKey: keys.publicKey };
    } else {
        config = {
            ...input.settings,
            vapidPublicKey: app.config.vapidPublicKey,
        };
        for (const name of ["resendToken", "twilioAuthToken"] as const) {
            const value = input[name];
            if (value !== undefined) {
                if (value) secrets[name] = seal(value, `application:${name}`);
                else delete secrets[name];
            }
        }
        if (
            (config.emailEnabled ||
                config.pushEnabled ||
                config.discordEnabled ||
                config.smsEnabled) &&
            !config.applicationUrl
        )
            throw new NotificationError(
                "Set the application URL before enabling notifications",
            );
        if (
            config.emailEnabled &&
            (!config.emailFrom ||
                (!secrets.resendToken && !process.env.RESEND_TOKEN))
        )
            throw new NotificationError(
                "Add a verified sender address and Resend API key",
            );
        if (
            config.pushEnabled &&
            (!secrets.vapidPrivateKey || !config.vapidSubject)
        )
            throw new NotificationError(
                "Generate push keys and add a contact email first",
            );
        if (
            config.smsEnabled &&
            (!secrets.twilioAuthToken ||
                !config.twilioAccountSid ||
                !config.twilioFrom)
        )
            throw new NotificationError(
                "Add the Twilio account, auth token and sending number",
            );
    }
    await saveAdmin(userId, {
        action: "settings",
        version: input.action === "settings" ? input.version : app.version,
        config,
        secrets,
    });
}
export async function updateUserSettings(
    userId: string,
    input: z.infer<typeof notificationCommand>,
) {
    if (input.action === "test") return queueTest(userId, input.channel);
    if (input.action === "preferences") {
        const current = await preference(userId);
        const webhook =
            input.discordWebhook === undefined
                ? current.webhook
                : input.discordWebhook
                  ? seal(input.discordWebhook, `discord:${userId}`)
                  : null;
        if (input.preferences.discord.length && !webhook)
            throw new NotificationError("Add your Discord webhook first");
        await saveUser(userId, {
            action: "preferences",
            version: input.version,
            config: input.preferences,
            webhook,
        });
    } else if (input.action === "subscribe") {
        const app = await configuration();
        if (!app.config.pushEnabled)
            throw new NotificationError(
                "Web push is not enabled by your administrator",
                409,
            );
        await saveUser(userId, {
            action: "subscribe",
            label: input.label,
            hash: createHash("sha256")
                .update(input.subscription.endpoint)
                .digest("hex"),
            subscription: seal(
                JSON.stringify(input.subscription),
                `push:${userId}`,
            ),
        });
    } else await saveUser(userId, input);
}
async function queueTest(userId: string, channel: Channel) {
    const app = await configuration();
    const prefs = await preference(userId);
    if (!enabled(app.config, channel))
        throw new NotificationError(
            "This channel is not enabled by your administrator",
            409,
        );
    if (channel === "discord" && !prefs.webhook)
        throw new NotificationError("Save your Discord webhook first");
    if (channel === "sms" && !prefs.config.phone)
        throw new NotificationError("Save your mobile number first");
    const db = await createSupabaseServiceClient();
    let device: string | undefined;
    if (channel === "push") {
        const rows = check(
            await db
                .from("push_subscription")
                .select("id")
                .eq("user", userId)
                .order("created_at", { ascending: false })
                .limit(1)
                .abortSignal(timeout()),
        );
        device = rows?.[0]?.id;
        if (!device) throw new NotificationError("Register this browser first");
    }
    const queued = await enqueueNotification({
        user: userId,
        channel,
        event: "test",
        key: `test:${crypto.randomUUID()}`,
        payload: {
            title: "Your Stash notifications are ready",
            body: "This is a test notification from Stash.",
            path: "/settings/notifications",
        },
        device,
    });
    if (!queued)
        throw new NotificationError("Daily notification limit reached", 429);
}
export const readDigest = buildDigest;
export type UserNotificationState = Awaited<
    ReturnType<typeof readUserSettings>
>;
export type AdminSettingsState = Awaited<ReturnType<typeof readAdminSettings>>;
