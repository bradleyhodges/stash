import type {
    InstanceConfig,
    InstanceConfigKey,
} from "@repo/database/instance-config/schema";

export type ConfigBooleanKey = {
    [Key in InstanceConfigKey]: InstanceConfig[Key] extends boolean
        ? Key
        : never;
}[InstanceConfigKey];

export interface ConfigFieldDefinition {
    key: InstanceConfigKey;
    label: string;
    /** Indent beneath this setting; declare the child after its parent. */
    childOf?: InstanceConfigKey;
    kind?:
        | "text"
        | "number"
        | "toggle"
        | "required"
        | "timezone"
        | "currency"
        | "country"
        | "region"
        | "select"
        | "email"
        | "url"
        | "stashProductKey";
    options?: readonly { value: string; label: string }[];
    hint?: string;
    min?: number;
    max?: number;
    placeholder?: string;
    required?: boolean;
    requiredIfKeyIsTrue?: ConfigBooleanKey;
    hideIfKeyIsTrue?: ConfigBooleanKey;
    hideIfKeyIsFalse?: ConfigBooleanKey;
    advanced?: boolean;
}

export interface ConfigSectionDefinition {
    title: string;
    description: string;
    fields: readonly ConfigFieldDefinition[];
    pushKeys?: boolean;
}

export const CONFIG_TABS = [
    { value: "general", label: "General" },
    { value: "integrations", label: "Integrations" },
    { value: "network", label: "Network" },
    { value: "providers", label: "Notifications" },
] as const;

export type ConfigTab = (typeof CONFIG_TABS)[number]["value"];

export const CONFIG_SECTIONS: Record<
    ConfigTab,
    readonly ConfigSectionDefinition[]
> = {
    general: [
        {
            title: "General settings",
            description: "Configure global and default settings for Stash.",
            fields: [
                { key: "instance_name", label: "Application name" },
                {
                    key: "country",
                    label: "Country",
                    kind: "country",
                    hint: "Used for public holidays and payment-date guidance.",
                },
                {
                    key: "region",
                    childOf: "country",
                    label: "State or region",
                    kind: "region",
                },
                {
                    key: "instance_url",
                    label: "Application URL",
                    kind: "url",
                    placeholder: "eg. https://stash.yourdomain.com",
                },
                {
                    key: "currency",
                    label: "Default currency",
                    kind: "currency",
                    hint: "Used for report totals, new records, planning scenarios and new metal quotes. Existing records keep their currency. Other currencies remain separate; amounts are not converted.",
                },
                {
                    key: "timezone",
                    label: "Default time zone",
                    kind: "timezone",
                    hint: "Used for notification schedules. Timestamps follow your device's time zone.",
                },
                {
                    key: "date_format",
                    label: "Date format",
                    kind: "select",
                    options: [
                        {
                            value: "DD/MM/YYYY",
                            label: "DD/MM/YYYY",
                        },
                        {
                            value: "MM/DD/YYYY",
                            label: "MM/DD/YYYY",
                        },
                    ],
                },
                {
                    key: "time_format",
                    label: "Time format",
                    kind: "select",
                    options: [
                        { value: "h:mm a", label: "12-hour" },
                        { value: "HH:mm", label: "24-hour" },
                    ],
                },
                {
                    key: "is_version_check_enabled",
                    label: "Check for new versions",
                    kind: "toggle",
                    hint: "Automatically check for new versions on GitHub.",
                },
                {
                    key: "is_logo_contribution_enabled",
                    label: "Share and reuse business logos",
                    kind: "toggle",
                    hint: "Use the shared logo cache. Non-Pro installations also contribute website domains and hashed brand names. Transaction details and credentials are never shared.",
                },
                {
                    key: "merchant_contributions_enabled",
                    label: "Allow merchant contributions",
                    kind: "toggle",
                    hint: "Let users search online for merchants and places and report missing merchants. Sharing a transaction example requires consent. Turning this off pauses queued reports and withdrawals.",
                },
            ],
        },
        {
            title: "Diagnostics",
            description:
                "Official Stash builds send diagnostics to Sentry for the web app and core service.",
            fields: [
                {
                    key: "is_automatic_issue_reporting_enabled",
                    label: "Automatically report issues",
                    kind: "toggle",
                    hint: "Send unexpected application errors and their stack traces to help us fix bugs.",
                },
                {
                    key: "is_anonymous_telemetry_enabled",
                    label: "Share anonymous telemetry",
                    kind: "toggle",
                    hint: "Share sampled performance traces, CPU profiles and application metrics to help us find slow operations.",
                },
            ],
        },
    ],
    integrations: [
        {
            title: "Connected services",
            description:
                "Application credentials. Personal account connections stay in Accounts and Income.",
            fields: [
                {
                    key: "is_redbark_api_enabled",
                    label: "Redbark",
                    kind: "required",
                    hint: "Always enabled. Redbark is required for this installation.",
                },
                { key: "redbark_api_key", label: "Redbark API key" },
                {
                    key: "is_stash_api_enabled",
                    label: "Enable Stash API",
                    kind: "toggle",
                    hint: "Turning this off keeps the saved key.",
                },
                {
                    key: "stash_api_key",
                    label: "Stash API key",
                    hint: "Store the key for this installation. No automatic import is currently connected.",
                },
                {
                    key: "is_coinmarketcap_api_enabled",
                    label: "Enable CoinMarketCap",
                    kind: "toggle",
                    hint: "Turning this off keeps the saved key.",
                },
                {
                    key: "coinmarketcap_api_key",
                    label: "CoinMarketCap API key",
                    hint: "Stored securely for this installation. Automatic CoinMarketCap imports are not currently available.",
                },
                {
                    key: "is_goldapi_api_enabled",
                    label: "Enable GoldAPI",
                    kind: "toggle",
                    hint: "Use GoldAPI for precious metal quotes when a key is configured.",
                },
                { key: "goldapi_api_key", label: "GoldAPI key" },
                {
                    key: "is_openai_api_enabled",
                    label: "Enable OpenAI",
                    kind: "toggle",
                    hint: "Turning this off keeps the saved key.",
                },
                { key: "openai_api_key", label: "OpenAI API key" },
            ],
        },
        {
            title: "Brandfetch",
            description: "Brand information and merchant logos.",
            fields: [
                {
                    key: "is_brandfetch_api_enabled",
                    label: "Enable Brandfetch",
                    kind: "toggle",
                    hint: "Turning this off keeps the saved client ID and key.",
                },
                { key: "brandfetch_client_id", label: "Brandfetch client ID" },
                { key: "brandfetch_api_key", label: "Brandfetch API key" },
            ],
        },
        {
            title: "Stripe",
            description: "Personal Stripe accounts are managed in Income.",
            fields: [
                {
                    key: "is_stripe_api_enabled",
                    label: "Enable Stripe",
                    kind: "toggle",
                    hint: "Allow connected Stripe accounts to sync. Turning this off keeps those connections saved.",
                },
            ],
        },
    ],
    network: [
        {
            title: "Requests and DNS cache",
            description:
                "Control outbound request deadlines, DNS caching, and the DNS servers used for outbound provider connections.",
            fields: [
                {
                    key: "is_network_api_request_timeout_secs",
                    label: "API request timeout",
                    kind: "number",
                    min: 1,
                    max: 300,
                    required: true,
                    advanced: true,
                    hint: "The maximum time to wait for a response from an external service. Enter 1 to 300 seconds.",
                },
                {
                    key: "is_network_use_dns_cache",
                    label: "Cache DNS lookups",
                    kind: "toggle",
                    hint: "Enable caching of DNS lookups to optimize performance and avoid making unnecessary API calls.",
                },
                {
                    key: "network_dns_cache_min_ttl",
                    label: "Minimum DNS lifetime (seconds)",
                    kind: "number",
                    min: 0,
                    max: 86400,
                    requiredIfKeyIsTrue: "is_network_use_dns_cache",
                    hideIfKeyIsFalse: "is_network_use_dns_cache",
                    advanced: true,
                    childOf: "is_network_use_dns_cache",
                },
                {
                    key: "network_dns_cache_max_ttl",
                    label: "Maximum DNS lifetime (seconds)",
                    kind: "number",
                    min: -1,
                    max: 86400,
                    hint: "Use -1 to follow the resolver's lifetime without an additional cap.",
                    requiredIfKeyIsTrue: "is_network_use_dns_cache",
                    hideIfKeyIsFalse: "is_network_use_dns_cache",
                    advanced: true,
                    childOf: "is_network_use_dns_cache",
                },
                {
                    key: "is_network_force_ipv4_resolution",
                    label: "Use IPv4 only",
                    kind: "toggle",
                    hint: "Force Stash to resolve IPv4 addresses first instead of IPv6.",
                    advanced: true,
                },
                {
                    key: "is_network_use_custom_dns_resolver",
                    label: "Use custom DNS resolvers",
                    kind: "toggle",
                    hint: "Turn off to use the host's DNS resolver.",
                },
                {
                    key: "network_custom_dns_resolver_ipv4_primary",
                    label: "Primary IPv4 resolver",
                    requiredIfKeyIsTrue: "is_network_use_custom_dns_resolver",
                    hideIfKeyIsFalse: "is_network_use_custom_dns_resolver",
                    advanced: true,
                    childOf: "is_network_use_custom_dns_resolver",
                },
                {
                    key: "network_custom_dns_resolver_ipv4_secondary",
                    label: "Secondary IPv4 resolver",
                    hideIfKeyIsFalse: "is_network_use_custom_dns_resolver",
                    advanced: true,
                    childOf: "is_network_use_custom_dns_resolver",
                },
                {
                    key: "network_custom_dns_resolver_ipv6_primary",
                    label: "Primary IPv6 resolver",
                    requiredIfKeyIsTrue: "is_network_use_custom_dns_resolver",
                    hideIfKeyIsFalse: "is_network_use_custom_dns_resolver",
                    hideIfKeyIsTrue: "is_network_force_ipv4_resolution",
                    advanced: true,
                    childOf: "is_network_use_custom_dns_resolver",
                },
                {
                    key: "network_custom_dns_resolver_ipv6_secondary",
                    label: "Secondary IPv6 resolver",
                    hideIfKeyIsFalse: "is_network_use_custom_dns_resolver",
                    hideIfKeyIsTrue: "is_network_force_ipv4_resolution",
                    advanced: true,
                    childOf: "is_network_use_custom_dns_resolver",
                },
            ],
        },
    ],
    providers: [
        {
            title: "Monthly digest",
            description:
                "Delivery follows each person's notification preferences and time zone.",
            fields: [
                {
                    key: "is_digest_enabled",
                    label: "Enable monthly digests",
                    kind: "toggle",
                    hint: "Send a review of the previous month to people who have opted in.",
                },
                {
                    key: "digest_day",
                    label: "Day of the month",
                    kind: "number",
                    min: 1,
                    max: 28,
                },
                {
                    key: "digest_hour",
                    label: "Delivery hour (0–23)",
                    kind: "number",
                    min: 0,
                    max: 23,
                    hint: "Also used for daily bill and purchase alerts.",
                },
            ],
        },
        {
            title: "Email",
            description: "Send notifications through Resend.",
            fields: [
                {
                    key: "is_notify_email_provider_enabled",
                    label: "Enable email notifications",
                    kind: "toggle",
                },
                {
                    key: "notify_email_sender_email",
                    label: "Sender email",
                    kind: "email",
                    hint: "Use a domain verified in Resend.",
                },
                {
                    key: "notify_email_resend_api_key",
                    label: "Resend API key",
                    requiredIfKeyIsTrue: "is_notify_email_provider_enabled",
                },
            ],
        },
        {
            title: "Browser push",
            description:
                "Keep the same signing keys to preserve registered browsers.",
            pushKeys: true,
            fields: [
                {
                    key: "is_notify_webpush_provider_enabled",
                    label: "Enable browser notifications",
                    kind: "toggle",
                },
                {
                    key: "notify_webpush_vapid_contact_email",
                    label: "VAPID contact email",
                    kind: "email",
                },
                {
                    key: "notify_webpush_vapid_subject",
                    label: "VAPID subject",
                    hint: "Optional mailto: address. Uses the contact email when blank.",
                },
                {
                    key: "notify_webpush_vapid_public_key",
                    label: "VAPID public key",
                },
                {
                    key: "notify_webpush_vapid_private_key",
                    requiredIfKeyIsTrue: "is_notify_webpush_provider_enabled",
                    label: "VAPID private key",
                    hint: "Replace only together with its matching public key.",
                },
            ],
        },
        {
            title: "Discord",
            description:
                "People connect their own private channel webhook in notification preferences.",
            fields: [
                {
                    key: "is_notify_discord_provider_enabled",
                    label: "Enable Discord notifications",
                    kind: "toggle",
                },
                {
                    key: "notify_discord_bot_username",
                    label: "Webhook username",
                    hint: "Uses the application name when blank.",
                },
                {
                    key: "notify_discord_bot_avatar_url",
                    label: "Webhook avatar URL",
                    kind: "url",
                },
                {
                    key: "is_notify_discord_use_mentions",
                    label: "Mention the configured role",
                    kind: "toggle",
                    hint: "Only the role below can be notified. Other mentions stay silent.",
                },
                {
                    key: "notify_discord_mention_role_id",
                    label: "Discord role ID",
                },
                {
                    key: "notify_discord_use_thread_id",
                    label: "Discord thread ID",
                    hint: "Optional thread within the webhook's channel.",
                },
            ],
        },
        {
            title: "SMS",
            description:
                "Send short alerts through Twilio. Provider charges may apply.",
            fields: [
                {
                    key: "is_notify_sms_provider_enabled",
                    label: "Enable SMS notifications",
                    kind: "toggle",
                },
                {
                    key: "notify_sms_twilio_account_sid",
                    label: "Twilio account SID",
                },
                {
                    key: "notify_sms_twilio_sender_number",
                    label: "Twilio sending number",
                    hint: "Use international format, for example +61412345678.",
                },
                {
                    key: "notify_sms_twilio_auth_token",
                    requiredIfKeyIsTrue: "is_notify_sms_provider_enabled",
                    label: "Twilio auth token",
                },
            ],
        },
    ],
};
