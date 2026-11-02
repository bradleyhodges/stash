# Instance configuration

`stash.instance_config` is the singleton source for application, integration,
notification and outbound network settings. Administrators edit it in **Settings >
Application**. Sections can move between tabs without changing the persistence
contract. Core and the supervised Next web process read the same configuration; other processes see a
saved change within five seconds. Database failures are surfaced rather than
silently replacing settings with defaults.

## Environment overrides

Every editable column accepts `STASH_` followed by its uppercase column name.
For example, `redbark_api_key` becomes `STASH_REDBARK_API_KEY` and `instance_url`
becomes `STASH_INSTANCE_URL`. An override wins over the database and appears as
environment managed in the form. Remove it and restart the container to restore
the saved value. Empty strings explicitly clear string settings; booleans accept
only `true` or `false`, and numeric settings accept whole numbers in their stated
range. Invalid values stop configuration-dependent work with a safe error.

In Compose, add optional overrides to the `stash.environment` section of
`docker-compose.yaml`, then recreate the app container. The default compose file
does not load a separate integrations file. No image build is required to change
these settings. Do not put credentials in `NEXT_PUBLIC_` variables.

| Area | Database columns (add `STASH_` and uppercase for environment names) |
| --- | --- |
| General | `instance_name`, `instance_url`, `currency`, `timezone`, `date_format`, `time_format`, `is_setup_complete`, `is_version_check_enabled` |
| Integrations | `stash_api_key`, `redbark_api_key`, `coinmarketcap_api_key`, `brandfetch_api_key`, `brandfetch_client_id`, `goldapi_api_key`, `openai_api_key` |
| Integration switches | `is_stash_api_enabled`, `is_redbark_api_enabled`, `is_coinmarketcap_api_enabled`, `is_brandfetch_api_enabled`, `is_goldapi_api_enabled`, `is_openai_api_enabled`, `is_stripe_api_enabled` |
| Logo contributions | `is_logo_contribution_enabled` (default true; opt-out in application settings) |
| Network | `is_network_use_dns_cache`, `network_dns_cache_min_ttl`, `network_dns_cache_max_ttl`, `is_network_use_custom_dns_resolver`, `network_custom_dns_resolver_ipv4_primary`, `network_custom_dns_resolver_ipv4_secondary`, `network_custom_dns_resolver_ipv6_primary`, `network_custom_dns_resolver_ipv6_secondary`, `is_network_force_ipv4_resolution`, `is_network_api_request_timeout_secs` |
| Digest | `is_digest_enabled`, `digest_day`, `digest_hour` |
| Discord | `is_notify_discord_provider_enabled`, `notify_discord_bot_username`, `notify_discord_bot_avatar_url`, `notify_discord_mention_role_id`, `notify_discord_use_thread_id`, `is_notify_discord_use_mentions` |
| Email | `is_notify_email_provider_enabled`, `notify_email_sender_email`, `notify_email_resend_api_key` |
| SMS | `is_notify_sms_provider_enabled`, `notify_sms_twilio_account_sid`, `notify_sms_twilio_sender_number`, `notify_sms_twilio_auth_token` |
| Web push | `is_notify_webpush_provider_enabled`, `notify_webpush_vapid_contact_email`, `notify_webpush_vapid_public_key`, `notify_webpush_vapid_private_key`, `notify_webpush_vapid_subject` |

The exact rule also applies to names already beginning with `stash`, such as
`STASH_STASH_API_KEY`. The retained legacy `stash_pro_product_key` column still
accepts `STASH_STASH_PRO_PRODUCT_KEY` for compatibility, but neither activates
the current Pro service. Activate through the **Stash Pro** settings panel or
first-run setup; core stores the resulting instance identity under the persistent
application directory. `singleton`, `version` and `updated_at` are internal
metadata, not settings. The schema and validators live in
`packages/database/instance-config/schema.ts`.

The Stash API key and CoinMarketCap key can be stored for their corresponding
integrations; saving them does not add a data importer or enable unsupported
features. Currency selects the metals quote currency; it does not convert the
application's existing AUD reports into other currencies. Setup completion is
installation metadata. Version checks compare stable GitHub releases with the
installed version and do not install updates.

Date format accepts `DD/MM/YYYY` (default) or `MM/DD/YYYY`. Time format accepts
`h:mm a` (default) or `HH:mm`. These control displayed full numeric dates and
times; date inputs and API payloads retain their existing machine-readable
formats. Environment overrides are `STASH_DATE_FORMAT` and `STASH_TIME_FORMAT`.

## Integration switches

Optional integrations start disabled. Enable an integration and configure its
credentials before using it. For example, a Docker override for CoinMarketCap
uses both `STASH_IS_COINMARKETCAP_API_ENABLED=true` and
`STASH_COINMARKETCAP_API_KEY`. An explicit `false` override wins over a saved
enabled value. Redbark is required: `is_redbark_api_enabled` is always `true`, and
attempts to disable it are rejected by the settings API and database.

Disabling an integration keeps its credentials and previously stored data. The
core and web handlers treat it as unavailable, just as when its credentials are
missing. GoldAPI and Stripe internal jobs skip without claiming work; merchant
enrichment omits disabled OpenAI and Brandfetch providers. Disabled Brandfetch
also stops supplying its client ID to newly rendered logo components. Existing
in-flight requests may finish before the new setting takes effect.

Stripe has an instance switch as well as each person's Income connection.
Disabling the instance switch blocks connection and synchronization, while
cached income remains readable and users can still disconnect. Stripe API keys
remain personal credentials, encrypted separately from the instance table.
Notification providers retain their own enable switches in Notifications.

Migration `0004-integration-enablement` enables optional integrations that already
have saved credentials, including active personal Stripe connections, to preserve
existing behavior. Environment-only integrations must explicitly enable their
switch when adopting the new environment names.

## Credentials

The supplied Compose deployment requires four independent secrets:
`STASH_ENCRYPTION_KEY`, `AUTH_SECRET`, `PG_PASSWORD` and `DB_PASSWORD`.
`STASH_ENCRYPTION_KEY` is 32 random bytes encoded as 64 hexadecimal characters.
The application container shares it between core and Next. `AUTH_SECRET` protects
signed sessions; the two database passwords belong to the owner and restricted
runtime logins. Core receives the owner URL for migrations, full backups and
recovery; Next does not. Preserve all four across ordinary upgrades. Internal
jobs and health endpoints do not use cron or healthcheck secrets. See
[self-hosting](self-hosting.md) for generation, URLs and existing-volume adoption.

Configuration secrets, Stripe credentials, personal Discord webhooks and push
subscription credentials use `packages/crypto` AES-256-GCM envelopes. The
encrypted payload binds each value to its field or owner/purpose. Admin responses
contain only presence flags, never plaintext or ciphertext. Blank replacement
fields keep the current value; removal is an explicit control. Environment
overrides are never copied into the database during a settings save.

Keep deployment secrets and downloaded backup recovery keys safely. Full Stash
archives contain the original application encryption key inside their payload;
archive encryption is enabled by default and uses its separate downloaded key.
Disabling archive encryption exposes the contained credentials. Existing database
dumps and deployment files may also contain historical secrets.

## Upgrade

Core applies the installed baseline and pending migrations automatically before
opening dynamic traffic. Stop old application processes before upgrading; do not
run them against the upgraded database. Migration `0003-instance-config`
merges legacy settings into the new table, preserves values already
present there, encrypts plaintext secrets and migrates older encrypted Stripe and
notification credentials. Supply the old base64 `STASH_INTEGRATION_ENCRYPTION_KEY`
to core if the database contains legacy ciphertext. An
unreadable or unrecognized credential fails and rolls back the migration; no
secret is discarded. After successful migration, the legacy key is not used for
normal writes, and both old tables and the obsolete settings SQL function are
removed. Failed migrations roll back and keep core unready; do not edit applied
migration files or their checksums to bypass a failure.

Old integration environment variable names no longer supply these settings.
Rename overrides using the column rule above, or enter the values in Settings.
Back up first and retain both keys until you have verified your upgraded backup.

## Network behavior

The settings control configured Redbark, Stripe, merchant enrichment, metals,
Pro, RBA reference reads, version checks and notification transports in Node.
Browser logo requests and database connections use their own network stacks.
Custom DNS uses only the configured resolver addresses and fails visibly if they
cannot resolve a host. Turn custom DNS off to use OS hosts files and split DNS.
Keep private service names in mind before selecting public resolvers.

DNS answers are bounded and cached using their TTLs. OS answers use a 60-second
TTL because the OS lookup API provides no TTL. Minimum `0` allows uncached
TTL-zero answers; maximum `-1` means no additional cap. IPv4-only mode uses A
records and IPv4 resolver addresses. The request timeout covers the response
body as well as connection setup. See `packages/network/README.md` for limits,
cancellation, connection reuse and SDK details.

## Jobs, backups and Pro state

Job schedules, timezones, enablement and run history live in separate durable
job tables, not `instance_config`. Administrators manage them in **Jobs**;
commands persist intent and core executes it internally. Disabling a schedule
does not cancel an existing run. See the [job contract](../apps/server/src/jobs/README.md).

Backup encryption/remote preferences and recovery keys live under `/data/backups`
by default; Pro identity and confirmed entitlements live under `/data/application`.
Keep the complete `/data` volume. `STASH_BACKUP_ENCRYPTION` and
`STASH_BACKUP_REMOTE` are optional literal `true`/`false` overrides. Encrypted
backup creation requires a generated recovery key; download and store it before
running or scheduling backups. Remote upload requires confirmed Pro entitlement.
An entitlement-check outage retains previously confirmed local features.

## Administration

Reads and writes require a current administrator role. Writes require the
browser's CSRF token and an allowed origin, enforce a version check, serialize
with role changes and record an audit event. A conflicting save keeps the draft
visible so the administrator can review and reload. Revoked access clears the
form. Validation prevents malformed resolvers and incomplete enabled providers.
