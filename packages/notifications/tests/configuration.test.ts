import assert from "node:assert/strict";
import { test } from "node:test";

import { instanceConfigFields } from "@repo/database/instance-config/schema";

import {
    enabled,
    notificationConfigPatch,
    notificationSettings,
} from "../configuration";
import { settingsSchema } from "../schemas";

test("notification settings expose supported fields without instance credentials", () => {
    const values = instanceConfigFields.parse({
        instance_name: "Household",
        instance_url: "http://stash.lan",
        is_digest_enabled: true,
        digest_day: 15,
        digest_hour: 8,
        is_notify_email_provider_enabled: true,
        notify_email_resend_api_key: "private-api-key",
        notify_webpush_vapid_private_key: "private-push-key",
        notify_webpush_vapid_contact_email: "owner@example.com",
        notify_discord_bot_username: "Household updates",
        notify_discord_use_thread_id: "123456789012345678",
    });
    const config = notificationSettings(values);
    assert.equal(config.title, "Household");
    assert.equal(config.applicationUrl, "http://stash.lan");
    assert.equal(config.digestEnabled, true);
    assert.equal(config.digestDay, 15);
    assert.equal(config.digestHour, 8);
    assert.equal(config.vapidSubject, "mailto:owner@example.com");
    assert.equal(config.discordUsername, "Household updates");
    assert.equal(config.discordThreadId, "123456789012345678");
    assert.equal(JSON.stringify(config).includes("private-"), false);
    const patch = notificationConfigPatch(config);
    for (const name of [
        "notify_email_resend_api_key",
        "notify_webpush_vapid_private_key",
        "notify_webpush_vapid_public_key",
        "is_setup_complete",
        "redbark_api_key",
    ])
        assert.equal(name in patch, false);
    assert.equal(patch.is_digest_enabled, true);
});

test("disabling the digest cancels digest work while preserving reminders and channel tests", () => {
    const config = settingsSchema.parse({
        emailEnabled: true,
        digestEnabled: false,
    });
    assert.equal(enabled(config, "email", "monthly_digest"), false);
    assert.equal(enabled(config, "email", "bill_due"), true);
    assert.equal(enabled(config, "email", "test"), true);
    assert.equal(
        enabled({ ...config, digestEnabled: true }, "email", "monthly_digest"),
        true,
    );
    assert.equal(
        enabled({ ...config, digestEnabled: true }, "push", "monthly_digest"),
        false,
    );
});

test("Discord options reject malformed IDs and credential-bearing avatar URLs", () => {
    for (const values of [
        { discordRoleId: "@everyone" },
        { discordThreadId: "123?other=1" },
        { discordAvatarUrl: "https://user:password@example.com/a.png" },
        { discordAvatarUrl: "javascript:alert(1)" },
        { discordUsername: "a".repeat(81) },
    ])
        assert.equal(settingsSchema.safeParse(values).success, false);
});
