import { createDecipheriv } from "node:crypto";

const configColumns = {
    title: "instance_name",
    applicationUrl: "instance_url",
    timezone: "timezone",
    digestDay: "digest_day",
    digestHour: "digest_hour",
    emailEnabled: "is_notify_email_provider_enabled",
    pushEnabled: "is_notify_webpush_provider_enabled",
    discordEnabled: "is_notify_discord_provider_enabled",
    smsEnabled: "is_notify_sms_provider_enabled",
    emailFrom: "notify_email_sender_email",
    twilioAccountSid: "notify_sms_twilio_account_sid",
    twilioFrom: "notify_sms_twilio_sender_number",
    vapidSubject: "notify_webpush_vapid_subject",
    vapidPublicKey: "notify_webpush_vapid_public_key",
};
const secretColumns = {
    resendToken: "notify_email_resend_api_key",
    twilioAuthToken: "notify_sms_twilio_auth_token",
    vapidPrivateKey: "notify_webpush_vapid_private_key",
};
const instanceSecretColumns = [
    "stash_api_key",
    "redbark_api_key",
    "coinmarketcap_api_key",
    "brandfetch_api_key",
    "goldapi_api_key",
    "openai_api_key",
    "stash_pro_product_key",
    ...Object.values(secretColumns),
];

function legacySecret(value, purpose, prefix) {
    const encodedKey = process.env.STASH_INTEGRATION_ENCRYPTION_KEY;
    if (!encodedKey || !/^[A-Za-z0-9+/]{43}=$/.test(encodedKey)) {
        throw new Error(
            "Legacy credentials require STASH_INTEGRATION_ENCRYPTION_KEY",
        );
    }
    if (!value.startsWith(prefix) || value.length > 8192) {
        throw new Error("Legacy credential has an invalid envelope");
    }
    const bytes = Buffer.from(value.slice(prefix.length), "base64");
    if (bytes.length < 29)
        throw new Error("Legacy credential has an invalid envelope");
    try {
        const decipher = createDecipheriv(
            "aes-256-gcm",
            Buffer.from(encodedKey, "base64"),
            bytes.subarray(0, 12),
        );
        decipher.setAAD(Buffer.from(purpose));
        decipher.setAuthTag(bytes.subarray(12, 28));

        return Buffer.concat([
            decipher.update(bytes.subarray(28)),
            decipher.final(),
        ]).toString("utf8");
    } catch {
        throw new Error("Legacy credential failed authentication");
    }
}

async function cryptoTools() {
    // Check before importing so environment validation cannot print secret data.
    if (!/^[\da-fA-F]{64}$/.test(process.env.STASH_ENCRYPTION_KEY ?? "")) {
        throw new Error("Credential migration requires STASH_ENCRYPTION_KEY");
    }

    return import("@repo/crypto");
}

async function seal(value, purpose) {
    const { encrypt } = await cryptoTools();

    return encrypt(JSON.stringify({ purpose, value }));
}

async function verify(value, purpose) {
    const { decrypt } = await cryptoTools();
    try {
        const decoded = JSON.parse(decrypt(value));
        if (decoded.purpose !== purpose || typeof decoded.value !== "string") {
            throw new Error("Invalid credential purpose");
        }
    } catch {
        throw new Error("Migrated credential failed authentication");
    }
}

/** Transfer settings and re-encrypt credentials before retiring legacy tables. */
export async function migrateInstanceConfig(client) {
    await client.query(`LOCK TABLE stash.application_settings, stash.instance_settings,
        stash.notification_preference, stash.push_subscription, stash.user_preferences
        IN SHARE ROW EXCLUSIVE MODE`);
    const existing = (
        await client.query(
            "SELECT * FROM stash.instance_config WHERE singleton FOR UPDATE",
        )
    ).rows[0];
    const application = (
        await client.query(
            "SELECT * FROM stash.application_settings WHERE id FOR UPDATE",
        )
    ).rows[0];
    const currency = (
        await client.query(
            "SELECT currency FROM stash.instance_settings WHERE singleton FOR UPDATE",
        )
    ).rows[0]?.currency;
    const values = {};
    if (!existing) {
        if (currency) values.currency = currency;
        values.version = application?.version ?? 0;
        values.is_digest_enabled =
            application?.config?.emailEnabled === true ||
            application?.config?.pushEnabled === true;
    }
    for (const [key, column] of Object.entries(configColumns)) {
        const value = application?.config?.[key];
        if (value !== undefined && existing?.[column] == null)
            values[column] = value;
    }
    const secrets = application?.secrets ?? {};
    if (Object.keys(secrets).some((key) => !(key in secretColumns))) {
        throw new Error(
            "Unknown application credential must be migrated before retiring settings",
        );
    }
    for (const [key, column] of Object.entries(secretColumns)) {
        if (secrets[key] && existing?.[column] == null) {
            const plaintext = legacySecret(
                secrets[key],
                `stash:notifications:application:${key}`,
                "v1:",
            );
            values[column] = await seal(plaintext, `instance-config:${column}`);
        }
    }
    // User-created flat configuration can contain plaintext before this upgrade.
    for (const column of instanceSecretColumns) {
        const value = existing?.[column];
        if (!value) continue;
        const purpose = `instance-config:${column}`;
        if (value.startsWith("v1.")) await verify(value, purpose);
        else values[column] = await seal(value, purpose);
    }
    if (!existing) {
        const columns = Object.keys(values);
        await client.query(
            `INSERT INTO stash.instance_config(singleton,${columns.join(",")}) VALUES(true,${columns.map((_, index) => `$${index + 1}`).join(",")})`,
            Object.values(values),
        );
    } else if (Object.keys(values).length) {
        await client.query(
            `UPDATE stash.instance_config SET ${Object.keys(values)
                .map((column, index) => `${column}=$${index + 1}`)
                .join(",")} WHERE singleton`,
            Object.values(values),
        );
    }
    await migrateOwnedCredentials(client, {
        table: "notification_preference",
        column: "discord_webhook",
        key: "user",
        prefix: "v1:",
        purpose: (row) => `stash:notifications:discord:${row.user}`,
    });
    await migrateOwnedCredentials(client, {
        table: "push_subscription",
        column: "subscription",
        key: "id",
        prefix: "v1:",
        purpose: (row) => `stash:notifications:push:${row.user}`,
    });
    await migrateOwnedCredentials(client, {
        table: "user_preferences",
        column: "stripe_api_key",
        key: "user",
        prefix: "stash:v1:",
        purpose: (row) => `stash:stripe:${row.user}`,
        allowPlaintext: (value) =>
            /^rk_(live|test)_[A-Za-z0-9]{16,300}$/.test(value),
    });
    await client.query(
        "DROP FUNCTION stash.application_admin_command(text,text,jsonb)",
    );
    // RESTRICT is deliberate: an unexpected dependency aborts the whole upgrade.
    await client.query(
        "DROP TABLE stash.application_settings, stash.instance_settings RESTRICT",
    );
}

async function migrateOwnedCredentials(
    client,
    { table, column, key, prefix, purpose, allowPlaintext },
) {
    // Fixed call-site identifiers; rows are paginated while holding migration locks.
    let after = "";
    for (;;) {
        const { rows } = await client.query(
            `SELECT "${key}","user",${column} AS credential FROM stash.${table} WHERE "${key}">$1 AND ${column} IS NOT NULL AND ${column}<>'' ORDER BY "${key}" LIMIT 100 FOR UPDATE`,
            [after],
        );
        if (!rows.length) break;
        for (const row of rows) {
            const binding = purpose(row);
            if (row.credential.startsWith("v1.")) {
                await verify(row.credential, binding);
                continue;
            }
            const value = allowPlaintext?.(row.credential)
                ? row.credential
                : legacySecret(row.credential, binding, prefix);
            await client.query(
                `UPDATE stash.${table} SET ${column}=$1 WHERE "${key}"=$2`,
                [await seal(value, binding), row[key]],
            );
        }
        after = rows.at(-1)[key];
    }
}
