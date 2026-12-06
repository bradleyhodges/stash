import "server-only";

import { createHash } from "node:crypto";

import { getDatabase } from "@repo/database/drizzle/client";
import {
    application_auditInStash as audits,
    notification_deliveryInStash as deliveries,
    notification_jobInStash as jobs,
    notification_preferenceInStash as preferences,
    user_roleInStash as rolesTable,
    push_subscriptionInStash as subscriptions,
    userInStash as usersTable,
} from "@repo/database/drizzle/schema";
import {
    getInstanceConfig,
    getStoredInstanceConfig,
} from "@repo/database/instance-config";
import { applyEnvironmentOverrides } from "@repo/database/instance-config/resolve";
import type { InstanceConfig } from "@repo/database/instance-config/schema";
import { count, desc, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import type { z } from "zod/v4";

import {
    enabled,
    notificationConfigPatch,
    notificationSettings,
} from "./configuration";
import { NotificationError } from "./errors";
import { enqueueNotification } from "./repository/delivery";
import { buildDigest } from "./repository/digest";
import { runQuery } from "./repository/query";
import { saveAdmin, saveUser } from "./repository/settings";
import {
    type adminCommand,
    type Channel,
    type notificationCommand,
    preferencesSchema,
} from "./schemas";
import { encryptionReady, seal } from "./secrets";

export { enabled } from "./configuration";
export { NotificationError } from "./errors";

export async function roleFor(userId: string): Promise<"admin" | "user"> {
    const db = getDatabase();
    const [row] = await runQuery(
        db
            .select({ role: rolesTable.role })
            .from(rolesTable)
            .where(eq(rolesTable.user, userId))
            .limit(1),
    );

    return row?.role === "admin" ? "admin" : "user";
}
export async function requireAdmin(userId: string) {
    if ((await roleFor(userId)) !== "admin")
        throw new NotificationError("Administrator access required", 403);
}
export async function configuration(signal?: AbortSignal) {
    signal?.throwIfAborted();
    const values = await getInstanceConfig();
    signal?.throwIfAborted();

    return {
        config: notificationSettings(values),
        secrets: notificationSecrets(values),
    };
}
function notificationSecrets(values: InstanceConfig) {
    return {
        resendToken: values.notify_email_resend_api_key,
        twilioAuthToken: values.notify_sms_twilio_auth_token,
        vapidPrivateKey: values.notify_webpush_vapid_private_key,
    };
}
async function storedConfiguration() {
    const stored = await getStoredInstanceConfig();

    return {
        ...stored,
        config: notificationSettings(stored.values),
        secrets: notificationSecrets(stored.values),
    };
}
export function secretValue(secrets: Record<string, string>, name: string) {
    return secrets[name] ?? "";
}
export async function preference(userId: string, signal?: AbortSignal) {
    const db = getDatabase();
    const [row] = await runQuery(
        db
            .select()
            .from(preferences)
            .where(eq(preferences.user, userId))
            .limit(1),
        signal,
    );

    return {
        version: row?.version ?? 0,
        config: preferencesSchema.parse(row?.config ?? {}),
        webhook: row?.discord_webhook ?? null,
    };
}
export async function readUserSettings(userId: string) {
    const db = getDatabase();
    const [app, prefs, devices, history, role] = await Promise.all([
        configuration(),
        preference(userId),
        runQuery(
            db
                .select({
                    id: subscriptions.id,
                    label: subscriptions.label,
                    created_at: subscriptions.created_at,
                    last_used_at: subscriptions.last_used_at,
                    endpoint_hash: subscriptions.endpoint_hash,
                })
                .from(subscriptions)
                .where(eq(subscriptions.user, userId))
                .orderBy(subscriptions.created_at)
                .limit(10),
        ),
        runQuery(
            db
                .select({
                    id: deliveries.id,
                    channel: deliveries.channel,
                    event: deliveries.event,
                    status: deliveries.status,
                    error_code: deliveries.error_code,
                    created_at: deliveries.created_at,
                    completed_at: deliveries.completed_at,
                })
                .from(deliveries)
                .where(eq(deliveries.user, userId))
                .orderBy(desc(deliveries.created_at))
                .limit(30),
        ),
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
        digestEnabled: app.config.digestEnabled,
    };
}
export async function readAdminSettings(userId: string, page = 1) {
    await requireAdmin(userId);
    const db = getDatabase();
    const [app, people, counts, history, audit, jobRows] = await Promise.all([
        storedConfiguration(),
        runQuery(
            db
                .select({
                    id: usersTable.id,
                    username: usersTable.username,
                    name: usersTable.name,
                    email: usersTable.email,
                })
                .from(usersTable)
                .orderBy(usersTable.id)
                .offset((page - 1) * 50)
                .limit(50),
        ),
        runQuery(db.select({ value: count().as("value") }).from(usersTable)),
        runQuery(
            db
                .select({
                    id: deliveries.id,
                    channel: deliveries.channel,
                    event: deliveries.event,
                    status: deliveries.status,
                    error_code: deliveries.error_code,
                    created_at: deliveries.created_at,
                    completed_at: deliveries.completed_at,
                })
                .from(deliveries)
                .orderBy(desc(deliveries.created_at))
                .limit(50),
        ),
        runQuery(
            db
                .select({
                    id: audits.id,
                    action: audits.action,
                    created_at: audits.created_at,
                })
                .from(audits)
                .orderBy(desc(audits.created_at))
                .limit(30),
        ),
        runQuery(
            db
                .select({
                    failures: jobs.failures,
                    last_finished_at: jobs.last_finished_at,
                    last_started_at: jobs.last_started_at,
                    processed: jobs.processed,
                    status: jobs.status,
                })
                .from(jobs)
                .where(eq(jobs.id, true))
                .limit(1),
        ),
    ]);
    const job = jobRows.at(0) ?? null;
    const roles = people.length
        ? await runQuery(
              db
                  .select({ user: rolesTable.user, role: rolesTable.role })
                  .from(rolesTable)
                  .where(
                      inArray(
                          rolesTable.user,
                          people.map((user) => user.id),
                      ),
                  ),
          )
        : [];

    // Use the same effective secrets as delivery while retaining the stored editor values.
    const credentials = notificationSecrets(
        applyEnvironmentOverrides(app.values),
    );

    return {
        version: app.version,
        settings: app.config,
        updatedAt: app.updated_at,
        credentials: {
            resend: Boolean(credentials.resendToken),
            twilio: Boolean(credentials.twilioAuthToken),
            push: Boolean(credentials.vapidPrivateKey),
        },
        encryptionReady: encryptionReady(),
        users: people.map((u) => ({
            ...u,
            isCurrentUser: u.id === userId,
            role: (roles ?? []).some(
                (r) => r.user === u.id && r.role === "admin",
            )
                ? ("admin" as const)
                : ("user" as const),
        })),
        userCount: Number(counts[0]?.value ?? 0),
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
    const app = await storedConfiguration();
    let values: Partial<InstanceConfig>;
    if (input.action === "generate_push_keys") {
        const effective = await getInstanceConfig();
        if (
            app.secrets.vapidPrivateKey ||
            effective.notify_webpush_vapid_private_key
        )
            throw new NotificationError(
                "Push keys already exist. Keep them to preserve registered devices",
                409,
            );
        const keys = webpush.generateVAPIDKeys();
        values = {
            notify_webpush_vapid_private_key: keys.privateKey,
            notify_webpush_vapid_public_key: keys.publicKey,
        };
    } else {
        values = notificationConfigPatch(input.settings);
        for (const key of Object.keys(values) as (keyof InstanceConfig)[]) {
            if (process.env[`STASH_${key.toUpperCase()}`] !== undefined)
                delete values[key];
        }
        if (input.resendToken !== undefined)
            values.notify_email_resend_api_key = input.resendToken;
        if (input.twilioAuthToken !== undefined)
            values.notify_sms_twilio_auth_token = input.twilioAuthToken;
    }
    await saveAdmin(userId, {
        action: "settings",
        version: input.action === "settings" ? input.version : app.version,
        values,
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
            hash: createHash("sha512")
                .update(input.subscription.endpoint)
                .digest("hex"),
            legacyHash: createHash("sha256")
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
    const db = getDatabase();
    let device: string | undefined;
    if (channel === "push") {
        const rows = await runQuery(
            db
                .select({ id: subscriptions.id })
                .from(subscriptions)
                .where(eq(subscriptions.user, userId))
                .orderBy(desc(subscriptions.created_at))
                .limit(1),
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
