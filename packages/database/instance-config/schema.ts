import { z } from "zod/v4";
import { validHolidayLocation } from "./location";

export {
    INSTANCE_CONFIG_KEYS as instanceConfigKeys,
    SECRET_CONFIG_KEYS as secretConfigKeys,
};

const SECRET_CONFIG_KEYS = [
    "stash_api_key",
    "redbark_api_key",
    "coinmarketcap_api_key",
    "brandfetch_api_key",
    "goldapi_api_key",
    "openai_api_key",
    "stash_pro_product_key",
    "notify_email_resend_api_key",
    "notify_sms_twilio_auth_token",
    "notify_webpush_vapid_private_key",
] as const satisfies readonly InstanceConfigKey[];

const secret = z.string().trim().max(8192).default("");

const email = z.union([z.literal(""), z.email().max(254)]).default("");

const ipv4 = z.union([z.literal(""), z.ipv4()]);

const ipv6 = z.union([z.literal(""), z.ipv6()]);

const snowflake = z
    .union([z.literal(""), z.string().regex(/^\d{15,22}$/)])
    .default("");

const httpUrl = z
    .url()
    .max(2048)
    .refine((value) => {
        const url = new URL(value);

        return (
            ["http:", "https:"].includes(url.protocol) &&
            !url.username &&
            !url.password
        );
    }, "Use an HTTP or HTTPS URL without credentials");

/** Flat settings mirror the database; this module is safe to import into forms. */
export const instanceConfigFields = z.strictObject({
    country: z.string().max(2).default(""),
    region: z.string().max(100).default(""),
    is_stash_api_enabled: z.boolean().default(false),
    is_redbark_api_enabled: z
        .literal(true, { error: "Redbark is required and cannot be disabled" })
        .default(true),
    is_coinmarketcap_api_enabled: z.boolean().default(false),
    is_brandfetch_api_enabled: z.boolean().default(false),
    is_logo_contribution_enabled: z.boolean().default(true),
    merchant_contributions_enabled: z.boolean().default(true),
    is_automatic_issue_reporting_enabled: z.boolean().default(true),
    is_anonymous_telemetry_enabled: z.boolean().default(true),
    is_goldapi_api_enabled: z.boolean().default(false),
    is_openai_api_enabled: z.boolean().default(false),
    is_stripe_api_enabled: z.boolean().default(false),
    is_setup_complete: z.boolean().default(false),
    currency: z
        .string()
        .refine(
            (value) => Intl.supportedValuesOf("currency").includes(value),
            "Choose a supported currency",
        )
        .default("AUD"),
    stash_api_key: secret,
    redbark_api_key: secret,
    coinmarketcap_api_key: secret,
    brandfetch_api_key: secret,
    brandfetch_client_id: z.string().trim().max(200).default(""),
    goldapi_api_key: secret,
    openai_api_key: secret,
    stash_pro_product_key: secret,
    timezone: z
        .string()
        .max(100)
        .refine((value) => {
            try {
                new Intl.DateTimeFormat("en", { timeZone: value });

                return true;
            } catch {
                return false;
            }
        }, "Choose an IANA time zone, such as Australia/Perth")
        .default("Australia/Perth"),
    date_format: z.enum(["DD/MM/YYYY", "MM/DD/YYYY"]).default("DD/MM/YYYY"),
    time_format: z.enum(["HH:mm", "h:mm a"]).default("h:mm a"),
    instance_name: z.string().trim().min(1).max(60).default("Stash"),
    instance_url: z
        .union([
            z.literal(""),
            httpUrl.refine((value) => {
                const url = new URL(value);

                return url.pathname === "/" && !url.search && !url.hash;
            }, "Use the application origin without a path"),
        ])
        .default(""),
    is_network_use_dns_cache: z.boolean().default(true),
    network_dns_cache_min_ttl: z.number().int().min(0).max(86400).default(0),
    network_dns_cache_max_ttl: z.number().int().min(-1).max(86400).default(-1),
    is_network_use_custom_dns_resolver: z.boolean().default(true),
    network_custom_dns_resolver_ipv4_primary: ipv4.default("1.1.1.1"),
    network_custom_dns_resolver_ipv4_secondary: ipv4.default("1.0.0.1"),
    network_custom_dns_resolver_ipv6_primary: ipv6.default(
        "2606:4700:4700::1111",
    ),
    network_custom_dns_resolver_ipv6_secondary: ipv6.default(
        "2606:4700:4700::1001",
    ),
    is_network_force_ipv4_resolution: z.boolean().default(false),
    is_network_api_request_timeout_secs: z
        .number()
        .int()
        .min(1)
        .max(300)
        .default(30),
    is_digest_enabled: z.boolean().default(false),
    digest_day: z.number().int().min(1).max(28).default(2),
    digest_hour: z.number().int().min(0).max(23).default(18),
    is_notify_discord_provider_enabled: z.boolean().default(false),
    notify_discord_bot_username: z.string().trim().max(80).default(""),
    notify_discord_bot_avatar_url: z
        .union([z.literal(""), httpUrl])
        .default(""),
    notify_discord_mention_role_id: snowflake,
    notify_discord_use_thread_id: snowflake,
    is_notify_discord_use_mentions: z.boolean().default(true),
    is_notify_email_provider_enabled: z.boolean().default(false),
    notify_email_sender_email: email,
    notify_email_resend_api_key: secret,
    is_notify_sms_provider_enabled: z.boolean().default(false),
    notify_sms_twilio_account_sid: z
        .union([z.literal(""), z.string().regex(/^AC[0-9a-fA-F]{32}$/)])
        .default(""),
    notify_sms_twilio_sender_number: z
        .union([z.literal(""), z.string().regex(/^\+[1-9]\d{7,14}$/)])
        .default(""),
    notify_sms_twilio_auth_token: secret,
    is_notify_webpush_provider_enabled: z.boolean().default(false),
    notify_webpush_vapid_contact_email: email,
    notify_webpush_vapid_public_key: z.string().max(100).default(""),
    notify_webpush_vapid_private_key: secret,
    notify_webpush_vapid_subject: z
        .union([
            z.literal(""),
            z
                .string()
                .max(260)
                .regex(/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/),
        ])
        .default(""),
    is_version_check_enabled: z.boolean().default(true),
});

export const instanceConfigSchema = instanceConfigFields.superRefine(
    (config, context) => {
        if (!validHolidayLocation(config.country, config.region)) {
            context.addIssue({
                code: "custom",
                path: ["region"],
                message: "Choose a supported country and state or region",
            });
        }

        if (
            config.network_dns_cache_max_ttl !== -1 &&
            config.network_dns_cache_max_ttl < config.network_dns_cache_min_ttl
        ) {
            context.addIssue({
                code: "custom",
                path: ["network_dns_cache_max_ttl"],
                message:
                    "Maximum TTL must be at least the minimum, or -1 for no cap",
            });
        }

        // An IPv4-only resolver needs an IPv4 server even if IPv6 addresses are saved
        const ipv4Servers = [
            config.network_custom_dns_resolver_ipv4_primary,
            config.network_custom_dns_resolver_ipv4_secondary,
        ];
        const servers = config.is_network_force_ipv4_resolution
            ? ipv4Servers
            : [
                  ...ipv4Servers,
                  config.network_custom_dns_resolver_ipv6_primary,
                  config.network_custom_dns_resolver_ipv6_secondary,
              ];
        if (
            config.is_network_use_custom_dns_resolver &&
            !servers.some(Boolean)
        ) {
            context.addIssue({
                code: "custom",
                path: ["network_custom_dns_resolver_ipv4_primary"],
                message: "Add a DNS server for the selected address family",
            });
        }
    },
);

export type InstanceConfig = z.infer<typeof instanceConfigSchema>;

export type InstanceConfigKey = keyof InstanceConfig;

const INSTANCE_CONFIG_KEYS = Object.keys(
    instanceConfigFields.shape,
) as InstanceConfigKey[];

export type SecretConfigKey = (typeof SECRET_CONFIG_KEYS)[number];

export type PublicInstanceConfig = Omit<InstanceConfig, SecretConfigKey>;

// Remove read defaults so omitted patch fields preserve stored values
const patchFields = Object.fromEntries(
    INSTANCE_CONFIG_KEYS.map((key) => [
        key,
        instanceConfigFields.shape[key].removeDefault().optional(),
    ]),
) as unknown as {
    [K in InstanceConfigKey]: z.ZodOptional<z.ZodType<InstanceConfig[K]>>;
};

export const instanceConfigPatchSchema = z.strictObject({
    version: z.number().int().nonnegative(),
    values: z.strictObject(patchFields),
});

export type InstanceConfigPatch = z.infer<typeof instanceConfigPatchSchema>;

/** A field's deployment override always matches its database column name. */
export const configEnvironmentName = (key: InstanceConfigKey): string =>
    `STASH_${key.toUpperCase()}`;

/** Identifies credential fields that are encrypted and excluded from public settings. */
export const isSecretConfigKey = (
    key: InstanceConfigKey,
): key is SecretConfigKey =>
    (SECRET_CONFIG_KEYS as readonly string[]).includes(key);
