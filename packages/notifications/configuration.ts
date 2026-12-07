import type { InstanceConfig } from "@repo/database/instance-config/schema";
import {
    type ApplicationSettings,
    type Channel,
    type EventType,
    settingsSchema,
} from "./schemas";

/** Applies the current provider and digest switches at scheduling and delivery. */
export const enabled = (
    config: ApplicationSettings,
    channel: Channel,
    event?: EventType | "test",
): boolean =>
    config[`${channel}Enabled`] &&
    (event !== "monthly_digest" || config.digestEnabled);

/** Keep the existing notification settings contract while the instance owns persisted configuration. */
export const notificationSettings = (
    values: InstanceConfig,
): ApplicationSettings =>
    settingsSchema.parse({
        title: values.instance_name,
        applicationUrl: values.instance_url,
        timezone: values.timezone,
        digestEnabled: values.is_digest_enabled,
        digestDay: values.digest_day,
        digestHour: values.digest_hour,
        emailEnabled: values.is_notify_email_provider_enabled,
        emailFrom: values.notify_email_sender_email,
        pushEnabled: values.is_notify_webpush_provider_enabled,
        vapidPublicKey: values.notify_webpush_vapid_public_key,
        // Older installations may have only the VAPID contact email
        vapidSubject:
            values.notify_webpush_vapid_subject ||
            (values.notify_webpush_vapid_contact_email
                ? `mailto:${values.notify_webpush_vapid_contact_email}`
                : ""),
        discordEnabled: values.is_notify_discord_provider_enabled,
        discordUsername: values.notify_discord_bot_username,
        discordAvatarUrl: values.notify_discord_bot_avatar_url,
        discordUseMentions: values.is_notify_discord_use_mentions,
        discordRoleId: values.notify_discord_mention_role_id,
        discordThreadId: values.notify_discord_use_thread_id,
        smsEnabled: values.is_notify_sms_provider_enabled,
        twilioAccountSid: values.notify_sms_twilio_account_sid,
        twilioFrom: values.notify_sms_twilio_sender_number,
    });

/** Translate only fields owned by the notification form; other instance settings remain untouched. */
export const notificationConfigPatch = (
    settings: ApplicationSettings,
): Partial<InstanceConfig> => ({
    instance_name: settings.title,
    instance_url: settings.applicationUrl,
    timezone: settings.timezone,
    is_digest_enabled: settings.digestEnabled,
    digest_day: settings.digestDay,
    digest_hour: settings.digestHour,
    is_notify_email_provider_enabled: settings.emailEnabled,
    notify_email_sender_email: settings.emailFrom,
    is_notify_webpush_provider_enabled: settings.pushEnabled,
    notify_webpush_vapid_subject: settings.vapidSubject,
    // Keep the contact field in sync for consumers of the older setting
    notify_webpush_vapid_contact_email: settings.vapidSubject.replace(
        /^mailto:/,
        "",
    ),
    is_notify_discord_provider_enabled: settings.discordEnabled,
    notify_discord_bot_username: settings.discordUsername,
    notify_discord_bot_avatar_url: settings.discordAvatarUrl,
    is_notify_discord_use_mentions: settings.discordUseMentions,
    notify_discord_mention_role_id: settings.discordRoleId,
    notify_discord_use_thread_id: settings.discordThreadId,
    is_notify_sms_provider_enabled: settings.smsEnabled,
    notify_sms_twilio_account_sid: settings.twilioAccountSid,
    notify_sms_twilio_sender_number: settings.twilioFrom,
});
