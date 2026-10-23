-- Credential transfer and legacy-table removal run in the same transaction in
-- scripts/instance-config-migration.mjs, using the application's crypto package.
CREATE TABLE IF NOT EXISTS stash.instance_config (
    singleton boolean PRIMARY KEY DEFAULT true,
    is_setup_complete boolean DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    currency text NOT NULL DEFAULT 'AUD',
    stash_api_key text,
    redbark_api_key text,
    coinmarketcap_api_key text,
    brandfetch_api_key text,
    brandfetch_client_id text,
    goldapi_api_key text,
    openai_api_key text,
    stash_pro_product_key text,
    timezone text,
    instance_name text DEFAULT 'Stash',
    instance_url text,
    is_network_use_dns_cache boolean DEFAULT true,
    network_dns_cache_min_ttl bigint DEFAULT 0,
    network_dns_cache_max_ttl bigint DEFAULT -1,
    is_network_use_custom_dns_resolver boolean DEFAULT true,
    network_custom_dns_resolver_ipv4_primary text DEFAULT '1.1.1.1',
    network_custom_dns_resolver_ipv4_secondary text DEFAULT '1.0.0.1',
    network_custom_dns_resolver_ipv6_primary text DEFAULT '2606:4700:4700::1111',
    network_custom_dns_resolver_ipv6_secondary text DEFAULT '2606:4700:4700::1001',
    is_network_force_ipv4_resolution boolean DEFAULT false,
    is_network_api_request_timeout_secs bigint DEFAULT 30,
    is_digest_enabled boolean DEFAULT false,
    digest_day bigint DEFAULT 2,
    digest_hour bigint DEFAULT 18,
    is_notify_discord_provider_enabled boolean DEFAULT false,
    notify_discord_bot_username text,
    notify_discord_bot_avatar_url text,
    notify_discord_mention_role_id text,
    notify_discord_use_thread_id text,
    is_notify_discord_use_mentions boolean DEFAULT true,
    is_notify_email_provider_enabled boolean DEFAULT false,
    notify_email_sender_email text,
    notify_email_resend_api_key text,
    is_notify_sms_provider_enabled boolean DEFAULT false,
    notify_sms_twilio_account_sid text,
    notify_sms_twilio_sender_number text,
    notify_sms_twilio_auth_token text,
    is_notify_webpush_provider_enabled boolean DEFAULT false,
    notify_webpush_vapid_contact_email text,
    notify_webpush_vapid_public_key text,
    notify_webpush_vapid_subject text,
    is_version_check_enabled boolean DEFAULT true
);

ALTER TABLE stash.instance_config
    ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS notify_webpush_vapid_private_key text;
ALTER TABLE stash.instance_config
    ADD CONSTRAINT instance_config_singleton_check CHECK (singleton),
    ADD CONSTRAINT instance_config_version_check CHECK (version >= 0),
    ADD CONSTRAINT instance_config_currency_check CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE stash.instance_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON stash.instance_config FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON stash.instance_config TO stash_app;
DROP POLICY IF EXISTS stash_server_access ON stash.instance_config;
CREATE POLICY stash_server_access ON stash.instance_config
    TO stash_app USING (true) WITH CHECK (true);

-- Retained SQL entry points must recognize the new authenticated envelope.
DO $migration$
DECLARE routine record;
BEGIN
    FOR routine IN
        SELECT pg_get_functiondef(p.oid) AS definition
        FROM pg_proc p
        WHERE p.pronamespace = 'stash'::regnamespace
          AND p.prokind IN ('f', 'p') AND p.prosrc LIKE '%stash:v1:%'
    LOOP
        EXECUTE replace(routine.definition, 'stash:v1:', 'v1.');
    END LOOP;
END
$migration$;
