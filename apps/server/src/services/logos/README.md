# Shared logos

`createLogoService` is the core-owned adapter for the version 1 contract in
`workers/logo-services/README.md`. It receives the configured network client,
the effective instance preference, confirmed local Pro status, and a safe issue
reporter. It does not read private Pro files or forward provider credentials.

The preference `is_logo_contribution_enabled` defaults to true and is stored by
migration `0011-logo-contributions.sql`. `STASH_IS_LOGO_CONTRIBUTION_ENABLED=false`
overrides a saved true value. Opt-out blocks shared lookups and contributions,
including process-cache hits; existing private/bundled artwork and the existing
external provider fallbacks remain usable. Confirmed Pro instances can look up
shared artwork but do not contribute. Confirmed identity still counts as Pro
when a later licensing or connectivity check reports an issue. If that state
cannot be read, contributions fail closed.

## Runtime integration

The instance composition creates the service with:

```ts
createLogoService({
    enabled: async () =>
        (await getInstanceConfig()).is_logo_contribution_enabled,
    isPro: async () => Boolean((await pro.getStatus()).instanceId),
    fetch: configuredFetch,
    report: (code) => reportSafeLogoIssue(code),
});
```

Keep the merchant adapter lazy at startup. The domain runner calls
`(await import("./merchants/adapter.js")).runMerchants(context, { logos })`.
Importing the merchant adapter at startup also imports secret-dependent database
configuration before the core has a chance to expose its startup health routes.

Mount `logoRoutes(logos, { actor: sessionBoundary.actor })` behind
`createSessionBoundary().authorize` through `buildServer.authenticated`. The core
prefix becomes `/_core/logos?domain=...` and
`/_core/logos/merchants/:publicMerchantId`. The first path accepts only a hostname.
The second requires a transaction linked through both the current user's bank
connection and current account, excludes deleted transactions/accounts, and reads
only a recognized stored identity from the enrichment/catalogue pipeline. It
never hashes a transaction description, raw merchant-name field, or caller name.
Both routes are private/no-store and are blocked/drained by snapshot maintenance.
Close the logo service before closing the configured network client.

## Privacy, freshness, and failure behavior

- Worker requests use two fixed HTTPS origins and reject redirects. Ingest takes
  only `{apiVersion:"1",domain,provider,merchantHash?}`. Names, transaction data,
  image URLs, credentials, cookies and instance identity are never sent.
- The optional alias uses SHA-512 of UTF-8 `stash-merchant-name:v2\0` followed by
  `name.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase()`. The separator
  is one NUL byte. A Worker miss or an older Worker's validation response can
  trigger a v1 SHA-256 lookup. An older Worker can also accept a v1 contribution
  after rejecting the new hash. Browser logo URLs use an owned merchant identifier
  or a hostname. Brandfetch verifies claimed names independently, and IconHorse
  contributions contain only the domain.
- Private/bundled images take precedence. The shared lookup precedes external
  artwork; the existing Brandfetch caching-authorization gate remains effective
  for enrichment. Domainless merchant aliases are served directly without
  inventing a domain or persisting a potentially ambiguous hash result.
- WebP responses are limited to 64 KiB. Stash requests `X-Stash-Logo-Validator:
  sha512` and checks RIFF/WebP framing and the SHA-512 representation digest.
  A Worker that echoes the selection must supply a matching SHA-512 ETag as
  well. Earlier workers and edge cache entries can supply the v1 SHA-256 ETag
  alone. Core's authenticated shared-logo routes use a SHA-512 ETag. The worker
  performs native validation and normalization.
  Positive domain cache lifetime is capped at five minutes and reduced by HTTP
  Age plus transfer time. Private/no-store/hash responses are not retained.
  Shared merchant bytes use their remaining lifetime in PostgreSQL; existing
  external artwork keeps its prior 30-day policy.
- At most eight remote operations run concurrently. Process limits are 120
  lookups/minute and 10 contributions/minute, 100/day. Cache/retry maps each hold
  at most 256 keys. The worker independently enforces durable/global quotas.
- Same-key calls share work. A cancelled caller detaches; the remote call is
  cancelled when no callers remain. Each remote request has a four-second
  deadline, and a website request has a twelve-second total route deadline.
- Failures retry on later demand after a bounded cooldown, without background
  timers. Ingest transient cooldowns are 60–900 seconds; terminal outcomes and
  successful contributions are suppressed for a day. A successful ingest allows
  an immediate cache recheck. The UI retains its existing provider/glyph fallbacks.
- The reporter and `status()` expose fixed issue codes and timestamps only, never
  raw transport errors, response bodies, names, hashes, domains or secrets.

## Validation and deployment

`tests/logos/*.test.ts` covers privacy, opt-out, licensing failures, budgets,
freshness, concurrent cancellation, real streaming deadlines and authenticated
routes. `tests/logos/postgres.integration.ts` creates and drops a uniquely named
database, exercising production ownership queries and logo persistence. Run it
with the same environment-file pattern as the other server database integrations.

Worker deployment remains a separate step. The inspected Cloudflare account's
Images access returned 403; Brandfetch needs an appropriately licensed server
credential. Neither worker source validation nor this client implementation
claims those external services are deployed. No live provider/database writes
are required by the automated root tests.
