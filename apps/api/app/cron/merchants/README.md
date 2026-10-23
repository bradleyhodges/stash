# Shared merchant enrichment

`GET /cron/merchants` runs every five minutes, independently of Redbark ingestion.
It requires `Authorization: Bearer <CRON_SECRET>` in every environment. The
Supabase migration backfills existing transactions and an ingestion trigger links
new transactions automatically. No external requests occur inside ingestion.

## Catalogue precedence

Apply `20261010044150_transaction_merchant_rules.sql` before deploying this version.
`@repo/txn-merchant` evaluates each imported transaction before committing its page.
Matches link to a curated merchant keyed by rule filename; narrow amount/currency
conditions cannot relabel other transactions sharing the original merchant name.
Each row records `merchant_rule_id` and `merchant_rule_version`; original provider
payloads remain intact. Rule identities record `source=txn_merchant`, rule ID and
catalogue hash. Providers cannot overwrite them.

Each cron invocation first rematches up to 200 stale or unevaluated transactions.
Paid jobs are eligible only when all their live transactions have been evaluated
against the current catalogue. Orphan merchants are not eligible. New catalogue
hashes automatically trigger bounded rematching, including removed/narrowed rules.
`rulesProcessed`, `rulesMatched`, `rulesAmbiguous`, `rulesRemaining` and
`catalogueVersion` report this pass independently of provider and image counts.
`rulesRemaining=true` means more work is queued, not completed coverage.

Bundled raster icons use the existing private image endpoint and have an infinite
expiry. A curated domain without an icon can enter the Brandfetch logo stage;
OpenAI identity research is skipped. Catalogue matching only needs `DATABASE_URL`;
missing provider credentials defer their stages without reserving paid quota.

To rematch existing transactions without contacting providers:

```sh
pnpm --filter api merchants:enrich --rules-only --rounds=50
```

Repeat until `remaining=false`; each round examines at most 200 rows. Catalogue
source, operator semantics and contribution checks are in
`packages/txn-merchant/README.md`. The migration and this application must ship
together; an older application does not know about catalogue precedence.

The persistence regression suite uses an empty local PostgreSQL database named
`merchant_rules_test`, supplied through `MERCHANT_TEST_DATABASE_URL`. Run
`pnpm --filter @repo/database test:merchant-rules`; it creates a minimal fixture
schema, loads the real merchant and projection functions plus the new migration,
and rolls everything back. CI provides a PostgreSQL service for this check.

## Data and lifetime

- `merchant`: one lookup per normalized merchant name and explicit country, or
  sanitized descriptor when the name is absent. Unicode/whitespace/case are
  normalized; punctuation is retained to avoid merging distinct businesses.
- `redbark_transaction.merchant_id`: shared foreign key. The
  `redbark_transactions` view includes `merchant_identity`; raw upstream fields
  remain unchanged. Identity fields include entity, brand, domain, location,
  ABN, phone, confidence, source, model and evidence URLs.
- `merchant_enrichment_job`: durable identify/fallback/logo stages, exclusive
  four-minute leases, expired-lease recovery, five bounded retries and cooldowns.
  Stage changes and identity writes are atomic. Ambiguous database failures stop
  the worker and recover through leases instead of replaying provider calls.
- Successful identity data stays fresh for one calendar year. Future ingestion
  queues expired identities; the existing identity remains available indefinitely
  during outages or low-confidence refreshes. Unidentified merchants automatically retry at a randomized instant in the
  following UTC calendar month, without another ingest. Model confidence is a heuristic, not a calibrated
  probability; acceptance additionally requires API-provided web-search evidence.
- Shared tables are service-only with RLS and revoked anonymous/authenticated
  access. Never return the descriptor, lookup key, or queue records to clients.
  Backend transaction queries must still filter by the authenticated owner.

## Providers and budgets

Add credentials and enable OpenAI and Brandfetch in Application settings. Deployment
overrides are `STASH_OPENAI_API_KEY`, `STASH_BRANDFETCH_API_KEY`, and
`STASH_BRANDFETCH_CLIENT_ID`, with `STASH_IS_OPENAI_API_ENABLED=true` and
`STASH_IS_BRANDFETCH_API_ENABLED=true`. Disabled providers behave like missing keys:
their paid stages defer without consuming provider quota, and saved credentials remain.
The API deployment uses `DATABASE_URL` and `CRON_SECRET`; it does not require
Supabase service credentials. `MERCHANT_OPENAI_MODEL` defaults to
`gpt-5.4-mini`, verified against the configured account. No additional SDK or
production dependency is required.

OpenAI uses Responses, strict JSON Schema, `store:false`, mandatory web search and at most four web-search
tool calls, a 4,000-token output ceiling and a 90-second timeout. Only merchant
name, sanitized descriptor and explicit country are sent; never user IDs,
account IDs, amounts or the full transaction. Emails and long numeric identifiers
are redacted, but free-text descriptors can still contain personal information;
apply the application's financial-data privacy policy to this processing.
Unverified optional contact fields become null; ABNs include checksum validation.
An inconclusive first identification receives one durable deeper research pass
with medium search context and up to six tool calls before the Brandfetch fallback.
Both passes require 70% confidence and real search evidence. Missing optional
legal/contact details do not disqualify a verified trading brand.

The database reserves usage **before** dispatch, including failed/uncertain
requests: 500 OpenAI attempts per UTC day; **100 Brandfetch Transaction attempts
per UTC calendar month and three per invocation**. External usage
of the same Brandfetch key is outside these counters; use a dedicated key.
Provider errors never trigger the paid fallback. Only an explicit unsuccessful
OpenAI identification, with known transaction country and no existing identity,
can enter the fallback stage. Country is never inferred from currency or bank
country: explicit `country_code` or recognized trailing AUS/USA/GBR/NZL only.
No automatic paid upgrade, payment flow, Brand API lookup or HTTP retry is used.

## Private image cache

`merchant_logo` stores real image bytes (`bytea`), media type, SHA-256, domain and
timestamps separately from identity records so normal transaction reads remain
small. Downloads are bounded to 256 KiB and 15 seconds, raster-only, checked by
signature and media type, with redirects rejected. Brand Search resolves an
exact identified domain (or one unambiguous exact brand name when no domain is
known). Downloads use the CDN asset URL issued by that response, restricted to
HTTPS on cdn.brandfetch.io. Generated lettermarks are disabled; missing artwork
remains an explicit cache miss.

The web application serves `/api/merchants/<merchant_id>/logo` from database
bytes, with session authentication and an active owned-transaction check before
every response, including 304s. Responses use private caching, ETags and nosniff;
there are no provider calls or credentials in browser responses. Use a normal
`<img>` with this same-origin URL; do not pass it through a public image optimizer.
Missing/expired images return 404 so the application can show a name/initials.

Private downloads are enabled under the confirmed caching agreement. Set
`BRANDFETCH_LOGO_CACHE_AUTHORIZED=false` to disable them explicitly. Image bytes
expire after 30 days; the worker refreshes images independently of identity data.
The configured client successfully retrieves Search-issued asset URLs. A CDN
`x-bf-error: automated_traffic` response produces `logo_automated_traffic` and
stops downloads; redirects are never followed or disguised as image data.

## Operations and verification

Deploy API and web after applying all merchant migrations. The Vercel schedule
only becomes active on deployment. API cron responses expose aggregate counts;
failures return 503 and report sanitized codes to Sentry. Inspect queue
`state`, `stage`, `last_error`, `available_at`, and provider usage counters for
backlog/quota diagnosis. Never reset usage counters to retry failed requests.
Do not log credentials or raw provider responses. Inconclusive second passes also use up to five Brand Search candidates as untrusted hints, verified with web research. Brand Search does not consume Transaction API credits.
The initial backlog is drained
gradually under the daily budget, prioritizing named merchants.

```sh
node --conditions=react-server --test apps/api/tests/merchants/*.test.mjs
node apps/api/node_modules/typescript/bin/tsc -p apps/api/tsconfig.json --noEmit --emitDeclarationOnly false
```

`apps/api/tests/merchants/database.sql` performs rollback-only database tests for
lease fencing, monthly budget limits, stale retention, private grants and binary
round-tripping. Run against the migrated database; it makes no provider calls.

References: [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs),
[Brand Search](https://docs.brandfetch.com/reference/brand-search-api),
[Transaction API](https://docs.brandfetch.com/reference/transaction-api),
[Logo API usage requirements](https://docs.brandfetch.com/logo-api/overview#usage-guidelines).

## Backfill and throughput

The deployed cron handles up to 60 stages with three concurrent requests per invocation.
Deploying the schedule is required: inserting jobs does not execute them, and local
Next.js development does not run Vercel cron. To drain existing named merchants now:

```sh
pnpm --filter api merchants:enrich --named-only --rounds=10
```

Omit `--named-only` to include descriptor-only records. Each round is bounded to
240 seconds and all runs share the database budgets. The command loads apps/api/.env,
resumes durable jobs, and prints aggregate counts only. It exits on blocking provider failures;
inspect job last_error and rerun after recovery. No usage counters are reset.

`logoBlocked` and `logo_cache_not_authorized` explicitly identify disabled private
image downloads. `merchant.identity.logo_url` retains the public Brandfetch CDN
reference where a domain is known; this is metadata, not stored image bytes. The
private image endpoint still serves only database bytes and never silently redirects
the browser to a third party. Brandfetch client IDs in these links are public IDs,
not the private Brandfetch API key.

For an authorized full production pass, including descriptor-only records:

```sh
pnpm --filter api merchants:enrich --prepare --daily-cap=5000 --rounds=50
```

`--prepare` queues missing identities and images, preserving existing data and
usage counters. Use it once at the start, then resume without it. The optional
operator daily cap is bounded to 5,000 OpenAI requests; normal cron remains at
500. Brandfetch Transaction retains its strict 100/month cap. If image access is
blocked, `--skip-logos` lets the identity pass continue while image jobs remain
queued for recovery. Attempt and completion timestamps support coverage audits.

Use `--only-logos` to drain image jobs without spending OpenAI credits. Operator
concurrency defaults to three and can be set from 1 to 12 with `--concurrency=N`;
reduce it if a provider throttles requests. Transient failures retain their
database backoff while other jobs continue. `stopReason` distinguishes blocking
errors and exhausted budgets. OpenAI credit exhaustion is reported as
`provider_insufficient_quota`; it defers the job without consuming an identification
failure attempt. Replenish credits before resuming the identity pass.

Quota errors also pause new claims and reservations for the affected stage until
the existing 24-hour deferral expires. This applies across cron invocations and
workers; an OpenAI pause does not block Brandfetch fallback or logo jobs. The
pause is derived from durable quota-error jobs, with an index on their stage and
retry deadline. Catalogue rules continue to run during the pause.

`GET /cron/merchants` returns HTTP 200 with `status: "deferred"`,
`stopReason: "provider_insufficient_quota"` and `cooldowns` (stage and `retryAt`)
when the provider quota is exhausted. This reports scheduled work, not completed
identification. Unexpected provider or database failures still return 503.
Transient 429s retain their normal retry backoff. Requests already in flight
when quota exhaustion is discovered may finish; no new requests are dispatched
after the shared cooldown is observed.
