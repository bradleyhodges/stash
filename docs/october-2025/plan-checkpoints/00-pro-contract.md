# Pro contract audit - 2026-10-28

Read-only metadata audit of Supabase project `povjzlybledcbjhiqwup` and Cloudflare. No customer/credential/subscription records, backup contents, or secret values were queried. No mutations occurred during this audit.

## Git boundaries

`workers` is its own clean Git repository, initially `main` at `cdabf88`. `apps/pro` is a separate repository with existing untracked scaffold files. Root ignores both. Commit proprietary work in `workers`; preserve the user's `apps/pro` work.

## Existing schema

- `public.user`: text ULID PK, `auth_user uuid NOT NULL` referencing auth.users, nullable `subscription` referencing stripe.subscriptions, `stripe_customer` referencing stripe.customers, `status` enum active/inactive/suspended/no_plan/pending_delete, names, timestamps, `is_livemode` default true.
- `public.product_key`: bigint identity PK, required `user`, nullable unique `key`, `instance` FK (delete restrict), activation/deletion/modification timestamps. No subscription link.
- `public.instance`: text ULID PK, required `user`, nullable `product_key` FK, `fingerprint`, OS/version/source version/commit/PostgreSQL version, heartbeat IP/time, timestamps. `key NOT NULL` has the broken literal-text default. `is_docker` defaults true; host-down/recovered/update notification switches default true; critical-updates-only false.
- `public.backup`: text ULID PK, required `user`, nullable `data uuid` FK to storage.objects (cascade delete), metadata, source/Postgres versions, database/images sizes, replaced_at and five-year expires_at. No instance/subscription/upload-state fields or modified_at.
- All four public tables and five pro tables have RLS enabled with no policies. Public anon/authenticated grants do not bypass RLS; pro datasets are service-role-only. No extra public indexes beyond PKs and unique product_key.key.
- Existing UPDATE timestamp triggers are AFTER triggers mutating NEW; repair to BEFORE. Backup's trigger also references missing modified_at. Fix only named triggers with additive SQL.
- `extensions.gen_random_bytes` exists. Correct key default is an evaluated `encode(extensions.gen_random_bytes(32), 'hex')`, not a quoted expression. Reject the existing literal and never silently rotate unknown existing credentials.
- No functioning notification tables exist. Legacy notification functions reference missing relations and must not be used.

## Subscription enforcement

`stripe.subscriptions`: text PK, required `_account_id`, `_raw_data`, nullable customer/livemode/status/current_period_start/current_period_end/cancel/trial timestamps/items. Status is nullable unrestricted text, so explicitly allow `active` and `trialing` for activation. A period-end cancellation flag alone does not revoke paid access. Product/price eligibility, account and live/test mode need explicit verified configuration. Catalog metadata can be inspected when implementing; never assume every Stripe subscription is Stash Pro.

Add explicit product_key.subscription and instance.subscription relationships. Retain legacy user.subscription for compatibility. Backfill only unambiguous valid ownership. Lock key and subscription during activation; enforce partial unique active instance per product key and subscription. Abort on conflicting existing records instead of selecting/deleting a winner. Persist an activation retry proof before network IO so a lost response is recoverable without allowing reuse of a consumed product key to steal a credential.

Store versioned credential hashes; authenticate using Bearer credential plus fingerprint header. Check user/key/instance/subscription revocation each request with uncached queries. Never log or place secrets in URLs. Keep last-known local entitlements on transient failure while remote APIs continue enforcing current licensing.

## Datasets and storage

- `pro.fx_rate`: date PK, created_at, nullable numeric AUD/NZD/CAD/GBP/EUR/DKK/NOK/PLN/SEK/BRL rates. Existing ingestion defines USD base.
- Crypto PIT: symbol, USD price, price_at, created_at, bigint identity; unique (symbol,price_at) INCLUDE(price).
- Metal PIT: metal, price_troy_ounce, timestamps, bigint identity; same instrument/time indexes. Existing ingestion includes HG without confirming ounce conversion; do not expose unsupported ounce semantics for copper.
- Daily summaries: instrument/date PK, nullable OHLC/previous close/change/percentage/spread/range JSON/modified; metals also market session timestamps. Existing configured instruments: BTC/ETH; XAU/XAG/XPT/XPD/HG.
- Private Storage bucket `stash_backup`, no MIME/size limits configured. Add bounded reservation/upload/complete flow: new verified object first, atomic current-pointer swap under per-user lock, old object deletion afterward with retryable cleanup. Never delete storage.objects directly to remove files.
- Backups require pending/complete state, object path, size/checksum/encryption format metadata and one-current-backup-per-user uniqueness. New notification outbox requires incident deduplication, lease, attempts, retry time and safe failure code.

## Worker contract target

- activation.usestash.net: POST /v1/activate, GET /v1/entitlement.
- heartbeat.usestash.net: POST /v1/heartbeat; one-minute monitor scan, five-minute outage threshold, transition-only alerts.
- entitlements.usestash.net: bounded FX/crypto/metals reads plus remote backup reservation/completion/download contracts.
- Credentials and entitlement responses use no-store. Dataset DTOs carry explicit USD/base/units/timestamps and preserve null as unavailable.
- Logo brandimage/ingest are separate from Pro license services; no transaction-matching ingestion in this goal.

## Deployment observations

Personal Cloudflare account currently has `stash-fx-rates` and `stash-valuables-pricing`; the five requested services are absent. Hyperdrive `89c4f0f15ff54dd8960219574b61b444` (`stashpro-supabase`) uses postgres and caches queries for 300 seconds. Use cache-disabled authorization transport: writes do not invalidate cached reads. Prefer a limited worker database role.

Live valuables pricing matches its Hyperdrive config. Live FX differs from source: SUPABASE_URL/SUPABASE_SECRET_KEY/BACKFILL_TOKEN bindings, no Hyperdrive; scheduled 0 16 * * *. Do not accidentally overwrite those workers while deploying the new services.

## Instance integration concerns

Product-key schemas disagree on hyphens/case. Normalize at a shared boundary. Existing fingerprint hashes stable IDs together with volatile MAC addresses; version the algorithm and persist activation identity under /data. A fingerprint deters sharing but is not hardware attestation. Existing UI treats any saved product key as a Pro license; replace with actual entitlement state.
