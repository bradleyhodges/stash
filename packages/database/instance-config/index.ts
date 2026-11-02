import "server-only";

import { decrypt, encrypt } from "@repo/crypto";

import {
    inTransaction,
    type Transaction,
    transactionClient,
} from "../transaction";
import {
    applyEnvironmentOverrides,
    InstanceConfigError,
    publicInstanceConfig,
    type StoredInstanceConfig,
} from "./resolve";
import {
    configEnvironmentName,
    type InstanceConfig,
    type InstanceConfigKey,
    type InstanceConfigPatch,
    instanceConfigFields,
    instanceConfigKeys,
    instanceConfigPatchSchema,
    instanceConfigSchema,
    isSecretConfigKey,
} from "./schema";

export type { InstanceConfigState, StoredInstanceConfig } from "./resolve";
export { InstanceConfigError } from "./resolve";
export type { InstanceConfig, InstanceConfigPatch } from "./schema";

interface ConfigRow {
    version: number;
    updated_at: string;
    values: Record<string, unknown>;
}
const CACHE_MS = 5_000;
let generation = 0;
let cached: { expires: number; data: StoredInstanceConfig } | undefined;
let pending: Promise<StoredInstanceConfig> | undefined;

function decodeRow(row: ConfigRow): StoredInstanceConfig {
    const values: Record<string, unknown> = {};
    const defaults = instanceConfigFields.parse({});
    for (const key of instanceConfigKeys) {
        const value = row.values[key];
        if (value === null || value === undefined) continue;
        if (isSecretConfigKey(key)) {
            if (value === "") {
                values[key] = "";
                continue;
            }
            try {
                if (typeof value !== "string")
                    throw new Error("Invalid credential");
                const payload: unknown = JSON.parse(decrypt(value));
                if (
                    typeof payload !== "object" ||
                    payload === null ||
                    !("purpose" in payload) ||
                    payload.purpose !== `instance-config:${key}` ||
                    !("value" in payload) ||
                    typeof payload.value !== "string"
                )
                    throw new Error("Invalid credential");
                values[key] = payload.value;
            } catch {
                throw new InstanceConfigError(
                    `Saved ${key} could not be decrypted. Check STASH_ENCRYPTION_KEY`,
                    503,
                );
            }
        } else
            values[key] =
                typeof defaults[key] === "number" && typeof value === "string"
                    ? Number(value)
                    : value;
    }
    const parsed = instanceConfigSchema.safeParse(values);
    if (!parsed.success)
        throw new InstanceConfigError(
            "Saved instance configuration is invalid",
            503,
        );

    return {
        version: Number(row.version),
        updated_at: row.updated_at,
        values: parsed.data,
    };
}

/** Read a fresh database snapshot, excluding environment overrides. Never send this to a client. */
export async function getStoredInstanceConfig(): Promise<StoredInstanceConfig> {
    const [row] = await transactionClient()<
        ConfigRow[]
    >`select version,updated_at,to_jsonb(c) as values from stash.instance_config c where singleton`;
    if (!row)
        throw new InstanceConfigError(
            "Instance configuration is missing. Run the database migration",
            503,
        );

    return decodeRow(row);
}

/** Invalidate this process immediately after saving; other processes refresh within five seconds. */
export function invalidateInstanceConfig() {
    generation++;
    cached = undefined;
    pending = undefined;
}

/** Runtime configuration uses a bounded, deduplicated cache and freshly applied environment overrides. */
export async function getInstanceConfig(): Promise<InstanceConfig> {
    let stored =
        cached && cached.expires > Date.now() ? cached.data : undefined;
    if (!stored) {
        if (!pending) {
            const readingGeneration = generation;
            const reading = getStoredInstanceConfig()
                .then((data) => {
                    if (readingGeneration === generation)
                        cached = { data, expires: Date.now() + CACHE_MS };

                    return data;
                })
                .finally(() => {
                    if (pending === reading) pending = undefined;
                });
            pending = reading;
        }
        stored = await pending;
    }

    return applyEnvironmentOverrides(stored.values);
}

async function requireAdmin(sql: Transaction, actor: string) {
    if (
        !(
            await sql`select "user" from stash.user_role where "user"=${actor} and role='admin'`
        ).length
    )
        throw new InstanceConfigError("Administrator access required", 403);
}

/** Administrator-only, shaped settings response that never includes credential values. */
export async function readInstanceConfig(actor: string) {
    return inTransaction(async (sql) => {
        await requireAdmin(sql, actor);
        const [row] = await sql<
            ConfigRow[]
        >`select version,updated_at,to_jsonb(c) as values from stash.instance_config c where singleton`;
        if (!row)
            throw new InstanceConfigError(
                "Instance configuration is missing",
                503,
            );

        return publicInstanceConfig(decodeRow(row));
    });
}

/** Commit a versioned patch under the same singleton lock used by administrator role changes. */
export async function saveInstanceConfigInTransaction(
    sql: Transaction,
    actor: string,
    input: InstanceConfigPatch,
): Promise<void> {
    const parsed = instanceConfigPatchSchema.safeParse(input);
    if (!parsed.success)
        throw new InstanceConfigError("Check the configuration fields");
    const [row] = await sql<
        ConfigRow[]
    >`select version,updated_at,to_jsonb(c) as values from stash.instance_config c where singleton for update`;
    await requireAdmin(sql, actor);
    if (!row)
        throw new InstanceConfigError("Instance configuration is missing", 503);
    if (Number(row.version) !== input.version)
        throw new InstanceConfigError(
            "Settings changed. Reload before saving",
            409,
        );
    if (
        (
            await sql`select id from stash.application_audit where actor=${actor} and created_at>now()-interval '1 minute' limit 30`
        ).length >= 30
    )
        throw new InstanceConfigError(
            "Too many settings changes. Try again shortly",
            429,
        );
    const current = decodeRow(row);
    const patch = parsed.data.values;
    const keys = Object.keys(patch) as InstanceConfigKey[];
    if (!keys.length) return;
    for (const key of keys) {
        if (process.env[configEnvironmentName(key)] !== undefined)
            throw new InstanceConfigError(
                `${configEnvironmentName(key)} controls this setting. Remove the environment override before changing it`,
                409,
            );
    }
    const merged = instanceConfigSchema.safeParse({
        ...current.values,
        ...patch,
    });
    if (!merged.success)
        throw new InstanceConfigError(
            merged.error.issues[0]?.message ?? "Check the settings",
        );
    const effective = applyEnvironmentOverrides(merged.data);
    validateProviders(effective);
    const update: Record<string, string | number | boolean | null> = {};
    for (const key of keys) {
        const value = merged.data[key];
        update[key] = isSecretConfigKey(key)
            ? value
                ? encrypt(
                      JSON.stringify({
                          purpose: `instance-config:${key}`,
                          value,
                      }),
                  )
                : null
            : value;
    }
    await sql`update stash.instance_config set ${sql(update)},version=version+1,updated_at=now() where singleton`;
    await sql`insert into stash.application_audit(actor,action,target) values(${actor},'settings',null)`;
}

function validateProviders(config: InstanceConfig) {
    if (
        (config.is_notify_email_provider_enabled ||
            config.is_notify_sms_provider_enabled ||
            config.is_notify_webpush_provider_enabled ||
            config.is_notify_discord_provider_enabled) &&
        !config.instance_url
    )
        throw new InstanceConfigError(
            "Set the application URL before enabling notifications",
        );
    if (
        config.is_notify_email_provider_enabled &&
        (!config.notify_email_sender_email ||
            !config.notify_email_resend_api_key)
    )
        throw new InstanceConfigError(
            "Add a verified sender address and Resend API key",
        );
    if (
        config.is_notify_sms_provider_enabled &&
        (!config.notify_sms_twilio_account_sid ||
            !config.notify_sms_twilio_sender_number ||
            !config.notify_sms_twilio_auth_token)
    )
        throw new InstanceConfigError(
            "Add the Twilio account, auth token and sending number",
        );
    if (
        config.is_notify_webpush_provider_enabled &&
        (!config.notify_webpush_vapid_private_key ||
            !config.notify_webpush_vapid_public_key ||
            !(
                config.notify_webpush_vapid_subject ||
                config.notify_webpush_vapid_contact_email
            ))
    )
        throw new InstanceConfigError(
            "Generate push keys and add a contact email first",
        );
}

/** Save encrypted values atomically, then make subsequent reads use the new snapshot. */
export async function saveInstanceConfig(
    actor: string,
    input: InstanceConfigPatch,
): Promise<void> {
    await inTransaction((sql) =>
        saveInstanceConfigInTransaction(sql, actor, input),
    );
    invalidateInstanceConfig();
}
