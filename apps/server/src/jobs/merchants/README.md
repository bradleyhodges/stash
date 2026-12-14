# Merchant enrichment

Core runs Merchants at minutes `2-59/5`, UTC. Its default budget is 240 seconds,
60 stages and three concurrent requests. Application settings → Jobs controls
the schedule, enablement, manual runs and history. No HTTP cron endpoint or
separate scheduler process is required.

## Catalogue and identity

Each invocation first rematches up to 800 stale or unevaluated transactions in
batches of 200 with a separate time budget. Catalogue identities take precedence over paid
research. Original provider fields remain intact; matching records retain the
rule/version and catalogue hash. Pending catalogue work is reported separately,
and `rulesRemaining` does not mean matching is complete.

Only merchants with live transactions fully evaluated against the current
catalogue can enter paid work. Curated identities skip research; a curated
domain without an icon can still need artwork. Bundled icons do not expire.
See `packages/txn-merchant/README.md` for catalogue authoring and validation.

## Corrections and community catalogue

An explicit transaction correction takes precedence over local patterns and
catalogue rules. When the user shares an example, a matching pattern can also
apply to eligible unmatched transactions on the same account. Users can preview
and select changes to existing matches in transaction review.

| Setting | Effect |
| --- | --- |
| `STASH_MERCHANT_CONTRIBUTIONS_ENABLED` | Leave unset for **Application settings → General → Allow merchant contributions** (on by default). Explicit `true` or `false` locks the switch. Turning it off disables hosted business and place searches and pauses delivery of reports and withdrawals before the next claim. |
| `MERCHANT_CONTRIBUTION_ORIGIN` | Optional HTTPS service origin for staging. Defaults to `https://merchants.usestash.net`. |
| `STASH_MERCHANT_CATALOGUE_ENABLED=true` | Enables the daily catalogue job and activation of verified public and Pro snapshots. |
| `STASH_MERCHANT_CATALOGUE_KEYS` | JSON object mapping release key IDs to base64url-encoded Ed25519 SPKI public keys. Obtain these through the release configuration. |

The **Merchant contributions** job leases requests from the encrypted outbox.
Its history records delivery counts. The hosted service permits 12 report
attempts per public IP address per UTC day for free and older instances.
Verified Pro instances receive 50 attempts per instance per UTC day. Core
obtains a daily pass separately so no licence credentials accompany a report.
When the service returns a rate limit, the encrypted report waits until the
indicated retry time without using up a delivery attempt.

The **Merchant catalogue** job verifies
signatures, content digests and merchant references before activation. Pro
downloads require an active hosted entitlement. If a licence lapses or its
access lease expires, new matches use the public or bundled catalogue and
historical assignments retain their artwork. Run either job from **Application
settings → Jobs** to verify staging connectivity. Keep signed release artifacts
available for the preceding release so the publisher can roll forward to its
contents if an accuracy regression warrants rollback.

Identity writes and stage changes are atomic. Durable identify/fallback/logo
stages have exclusive leases, bounded retries and cooldowns. Uncertain database
failures stop work instead of replaying provider requests. Successful identities
remain available during outages; refresh eligibility and monthly retries never
discard the last valid identity.

## Provider configuration and quotas

Enable OpenAI and Brandfetch in Application settings and save their credentials.
The corresponding deployment overrides are `STASH_OPENAI_API_KEY`,
`STASH_BRANDFETCH_API_KEY`, `STASH_BRANDFETCH_CLIENT_ID`,
`STASH_IS_OPENAI_API_ENABLED` and `STASH_IS_BRANDFETCH_API_ENABLED`.
Disabled providers preserve saved keys and defer their stages without reserving
paid requests. Catalogue matching remains available without provider keys.

`MERCHANT_OPENAI_MODEL` selects the research model. Research sends merchant name,
sanitized descriptor and explicit country, never user/account IDs, amounts or
full transactions. Free text can still contain personal information. Responses
require strict structured output, sufficient confidence and web-search evidence;
optional unverified contact fields become null. An inconclusive first pass can
receive one durable deeper-research pass before the paid fallback.

Usage is reserved before dispatch, including failed or uncertain requests:
500 OpenAI attempts per UTC day and 100 Brandfetch Transaction attempts per UTC
month, with at most three fallback requests per invocation. Usage outside Stash
is not counted. Provider errors do not trigger paid fallback, and country is
never inferred from a currency or bank. Never reset counters to retry failures.

## Private artwork

Artwork is separate from identity data and stored as image bytes, media type and
SHA-512. Downloads are bounded, raster-only and checked by both signature and
media type; redirects and arbitrary provider URLs are rejected. Shared cached
artwork is preferred where available. Missing artwork remains a cache miss.
`BRANDFETCH_LOGO_CACHE_AUTHORIZED=false` disables external logo caching.

The web merchant-logo endpoint checks the session and active transaction
ownership before every response, including conditional requests. Images use
private caching, ETags and `nosniff`. Use a normal same-origin image element,
not a public image optimizer. Never expose queue descriptors, lookup keys,
provider credentials or raw provider failures in browser responses or logs.

## Operator command

From the repository root:

```sh
pnpm --filter server merchants:enrich --rules-only --rounds=50
pnpm --filter server merchants:enrich --named-only --rounds=10
pnpm --filter server merchants:enrich --prepare --daily-cap=5000 --rounds=50
```

The command loads `packages/database/.env`. `--rounds` is 1–50 and
`--concurrency` is 1–12, default 3. Each round is bounded to 240 seconds and
shares database leases/quotas with scheduled work. `--skip-logos` and
`--only-logos` are mutually exclusive. `--rules-only` avoids provider calls;
repeat until `remaining=false`. `--prepare` queues eligible backfill work and
`--daily-cap` explicitly raises the operator OpenAI cap, up to 5,000.

Inspect queue `state`, `stage`, `last_error`, `available_at` and provider usage
for backlog diagnosis. Higher concurrency does not bypass quotas or provider
limits. Run `pnpm --filter server test` for the preserved domain suites and
`pnpm --filter server typecheck` for the current runtime. Database regression
suites live under `packages/database/tests`; obsolete public-schema SQL/RPC
fixtures are not current-schema verification.
