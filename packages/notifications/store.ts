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
    type StoredInstanceConfig,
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
import { runQuery } from "./repository/query";
import { saveAdmin, saveUser } from "./repository/settings";
import {
    type ApplicationSettings,
    type adminCommand,
    type Channel,
    type NotificationPreferences,
    type notificationCommand,
    preferencesSchema,
} from "./schemas";
import { encryptionReady, seal } from "./secrets";

export { enabled } from "./configuration";
export { NotificationError } from "./errors";
export { buildDigest as readDigest } from "./repository/digest";

const ADMIN_PAGE_SIZE = 50;

const MAX_USER_DEVICES = 10;

const USER_HISTORY_LIMIT = 30;

const ADMIN_DELIVERY_HISTORY_LIMIT = 50;

const ADMIN_AUDIT_HISTORY_LIMIT = 30;

/** Treats accounts without an explicit administrator role as ordinary users. */
export const roleFor = async (userId: string): Promise<"admin" | "user"> => {
    const db = getDatabase();
    const [row] = await runQuery(
        db
            .select({ role: rolesTable.role })
            .from(rolesTable)
            .where(eq(rolesTable.user, userId))
            .limit(1),
    );

    return row?.role === "admin" ? "admin" : "user";
};

/** Rejects a settings operation before reading or mutating administrator data. */
export const requireAdmin = async (userId: string): Promise<void> => {
    if ((await roleFor(userId)) !== "admin")
        throw new NotificationError("Administrator access required", 403);
};

type NotificationSecrets = {
    resendToken: string;
    twilioAuthToken: string;
    vapidPrivateKey: string;
};

type NotificationConfiguration = {
    config: ApplicationSettings;
    secrets: NotificationSecrets;
};

/** Reads effective settings for delivery, including instance environment overrides. */
export const configuration = async (
    signal?: AbortSignal,
): Promise<NotificationConfiguration> => {
    signal?.throwIfAborted();
    const values = await getInstanceConfig();
    signal?.throwIfAborted();

    return {
        config: notificationSettings(values),
        secrets: notificationSecrets(values),
    };
};

export const secretValue = (
    secrets: Record<string, string>,
    name: string,
): string => secrets[name] ?? "";

type StoredNotificationPreference = {
    version: number;
    config: NotificationPreferences;
    webhook: string | null;
};

/** Reads saved preferences and supplies schema defaults for a new user. */
export const preference = async (
    userId: string,
    signal?: AbortSignal,
): Promise<StoredNotificationPreference> => {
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
};

type DeliveryHistory = Pick<
    typeof deliveries.$inferSelect,
    | "id"
    | "channel"
    | "event"
    | "status"
    | "error_code"
    | "created_at"
    | "completed_at"
>;

export type UserNotificationState = {
    version: number;
    preferences: NotificationPreferences;
    discordConfigured: boolean;
    devices: Pick<
        typeof subscriptions.$inferSelect,
        "id" | "label" | "created_at" | "last_used_at" | "endpoint_hash"
    >[];
    history: DeliveryHistory[];
    role: "admin" | "user";
    providers: Record<Channel, boolean>;
    vapidPublicKey: string;
    digestDay: number;
    digestHour: number;
    digestEnabled: boolean;
};

/** Builds the user settings view without provider credentials or device subscriptions. */
export const readUserSettings = async (
    userId: string,
): Promise<UserNotificationState> => {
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
                .limit(MAX_USER_DEVICES),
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
                .limit(USER_HISTORY_LIMIT),
        ),
        roleFor(userId),
    ]);

    // Until preferences are saved, inherit the instance time zone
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
};

export type AdminSettingsState = {
    version: number;
    settings: ApplicationSettings;
    updatedAt: string;
    credentials: { resend: boolean; twilio: boolean; push: boolean };
    encryptionReady: boolean;
    users: (Pick<
        typeof usersTable.$inferSelect,
        "id" | "username" | "name" | "email"
    > & {
        isCurrentUser: boolean;
        role: "admin" | "user";
    })[];
    userCount: number;
    page: number;
    history: DeliveryHistory[];
    audit: Pick<typeof audits.$inferSelect, "id" | "action" | "created_at">[];
    job: Pick<
        typeof jobs.$inferSelect,
        | "failures"
        | "last_finished_at"
        | "last_started_at"
        | "processed"
        | "status"
    > | null;
};

/** Builds the administrator view with bounded history and credential presence indicators. */
export const readAdminSettings = async (
    userId: string,
    page: number = 1,
): Promise<AdminSettingsState> => {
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
                .offset((page - 1) * ADMIN_PAGE_SIZE)
                .limit(ADMIN_PAGE_SIZE),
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
                .limit(ADMIN_DELIVERY_HISTORY_LIMIT),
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
                .limit(ADMIN_AUDIT_HISTORY_LIMIT),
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

    // Use the same effective secrets as delivery while retaining the stored editor values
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
};

/** Applies role changes and versioned provider settings for an administrator. */
export const updateAdminSettings = async (
    userId: string,
    input: z.infer<typeof adminCommand>,
): Promise<void> => {
    await requireAdmin(userId);

    if (input.action === "role") {
        await saveAdmin(userId, input);

        return;
    }

    const app = await storedConfiguration();
    let values: Partial<InstanceConfig>;

    if (input.action === "generate_push_keys") {
        // An existing VAPID key identifies registered browsers and cannot be replaced here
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
        // Leave environment-managed fields out of the persisted editor patch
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
};

/** Saves user choices, seals device credentials or queues a requested trial delivery. */
export const updateUserSettings = async (
    userId: string,
    input: z.infer<typeof notificationCommand>,
): Promise<void> => {
    if (input.action === "test") return queueTest(userId, input.channel);

    if (input.action === "preferences") {
        // An omitted webhook keeps the current value; an empty string explicitly clears it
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

        // Send both hashes so the repository can rekey an existing device in place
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
};

/** Reads saved editor settings and their version without applying environment overrides. */
const storedConfiguration = async (): Promise<
    StoredInstanceConfig & NotificationConfiguration
> => {
    const stored = await getStoredInstanceConfig();

    return {
        ...stored,
        config: notificationSettings(stored.values),
        secrets: notificationSecrets(stored.values),
    };
};

/** Projects the provider credentials used by the delivery worker. */
const notificationSecrets = (values: InstanceConfig): NotificationSecrets => ({
    resendToken: values.notify_email_resend_api_key,
    twilioAuthToken: values.notify_sms_twilio_auth_token,
    vapidPrivateKey: values.notify_webpush_vapid_private_key,
});

/** Queues a test only after the required destination has been registered by the user. */
const queueTest = async (userId: string, channel: Channel): Promise<void> => {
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

    // A push test targets only the most recently registered device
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
};
