# Supabase performance and cache implementation

Date: 18 October 2026. Branch: `master`.

The [API read efficiency follow-up](api-read-efficiency-2026-10-18.md) narrows these reads further and records live before/after payload comparisons. Vehicle artwork now uses a separate `vehicles` scope; other portfolio scopes retain the financial inputs without the image bytes.

The database migration is applied to the linked Supabase project. Application changes are committed locally and have not been deployed or pushed by this task. Other work already in progress in the checkout was preserved.

## Findings and changes

The supplied development log showed approximately 300–722 ms per Supabase read and sixteen wealth-source queries. The log's `auto no cache` message describes Next.js fetch caching; it does not prove PostgreSQL is taking that entire time. Network transport, request handling, and development overhead contribute too. Supabase is in Tokyo (`ap-northeast-1`); the deployed application function region was not verified.

The app uses custom NextAuth authentication and server-side Supabase service credentials, with explicit ownership checks. Browser financial reads go through authenticated API routes. Direct browser PostgREST helpers would require a different authentication/RLS integration, so they are not a safe drop-in replacement here.

| Area | Before | After |
| --- | --- | --- |
| Sidebar navigation | Kumo's default anchor reloaded the document and discarded client state | `NavigationLinkProvider` uses Next.js links, retaining the app and its query cache; route prefetch is disabled to avoid loading every finance page |
| Mobile sidebar | Document navigation implicitly reset the open drawer | Actual pathname changes close the drawer and restore focus; modified/new-tab clicks leave it open |
| Query ownership | Module-global `QueryClient` mounted at the root | Client instance belongs to the mounted authenticated account; switching accounts replaces it and unmounting clears/cancels pending work |
| Wealth reads | Every consumer requested the full sixteen-source result | Explicit scopes omit unrelated supporting collections while retaining all seven portfolio sources and accurate summary calculations |
| Wealth cache keys | Page only | Page and scope; successful mutations invalidate all wealth scopes |
| Merchant artwork | Every authorized request loaded the stored bytes again | Bounded, process-local sixty-second cache using `@supabase-cache-helpers/postgrest-server@0.4.0`; concurrent cold reads share one executed promise |
| Transaction feed | Repeated PL/pgSQL date parsing, unconditional regular expressions, broad intermediate rows and numbering before pagination | PostgreSQL soft date validation, cheap guards before regex work, narrower intermediate rows, top-N pagination before numbering |

### Wealth query counts

These are source-query counts when each portfolio collection fits its bounded fetch. Larger collections can require additional pagination requests. Reads remain concurrent; fewer calls do not imply the same proportional reduction in elapsed time.

| Pages / scope | Queries before | Queries after |
| --- | ---: | ---: |
| Accounts, assets, property, vehicles, liabilities, loan-account selectors / `portfolio` | 16 | 7 |
| Overview / `overview` | 16 | 8 |
| Goals / `goals` | 16 | 8 |
| Superannuation / `super` | 16 | 8 |
| Planning / `planning` | 16 | 8 |
| Investments / `investments` | 16 | 9 |
| History / `history` | 16 | 10 |
| Existing callers with no scope / `all` | 16 | 16 |

Scopes retain the complete portfolio to avoid incorrect totals and linked-account information. Omitted supporting collections are empty, and scoped responses identify their scope. The default full response remains compatible. Input validation rejects unsupported scopes. API responses remain private and `no-store`; browser query freshness stays at thirty seconds.

## Cache boundaries

The requested library is used where sharing is safe: merchant artwork bytes. Authentication and a fresh merchant-ownership query run before every response, including conditional `304` responses. Authentication, ownership results, financial records and owner-derived transaction categories are not stored in a shared server cache.

The server cache holds at most 32 entries, retains no oversized artwork, and checks the source expiry before returning bytes. Missing results and failures do not populate it. Updates become visible within the sixty-second process-local TTL. There is no Redis dependency, cross-instance cache, background stale revalidation, or fallback to expired artwork. Each reader factory has an isolated cache for its database client; the application reader uses the configured service client.

The helper's installed implementation uses query-derived keys, which do not automatically establish an authorization boundary. Its lazy PostgREST builders also need an executed-promise wrapper to coalesce actual concurrent requests. Regression tests exercise both constraints. Eight simultaneous reads plus a repeat read result in one database fetch.

The library's React Query adapter was evaluated but not added: existing TanStack Query hooks already cache authenticated API responses. Retaining that boundary avoids exposing service credentials or assuming browser access to owner-protected tables. Broader shared caching of private data requires a separately designed identity, revocation and invalidation contract.

## Transaction migration and evidence

Migration: `packages/setup/supabase/migrations/20261018135145_transaction_feed_query_performance.sql`. The filename matches the version recorded by Supabase when it was applied.

The change preserves the signature, owner predicates, transfer ambiguity checks, filters, absolute pagination positions, output shape, `SECURITY INVOKER`, volatility, empty search path, timeouts and function grants. `anon` and `authenticated` cannot execute it; `service_role` can. Malformed timezone offsets now remain visible as unpaired records instead of aborting the feed.

Live read-only measurements on PostgreSQL 17.11:

- Baseline samples: approximately 171–211 ms for the full first-page query.
- Exact replacement body before application: 126.706 ms, with top-N sorting and no physical reads.
- Actual function after application: 130.204 ms, including a small owner-selection subquery used by the measurement; no physical reads.
- Ten live old/new filter scenarios produced identical JSON before application.

These are individual database measurements, not production browser percentiles or a promised end-to-end speedup. An isolated PostgreSQL 18 fixture suite additionally tested 5,412 synthetic rows, 52 old/new JSON comparisons, transfer ambiguity, ownership, filters, pagination, malformed dates, and unchanged ACL/settings. The final local measured call was 70 ms; its EXPLAIN sample was 47.024 ms. Local timing is not directly comparable with Supabase timing.

No additional transaction index was justified by these plans. No data rows were migrated.

## Validation

Final focused checks passed:

| Check | Result |
| --- | --- |
| Web scope, API, record-contract and merchant-access tests | 102 passed across seven files |
| Navigation, account-cache isolation and mobile-navigation component tests | 12 passed across three files |
| Merchant artwork cache tests | 6 passed |
| Transaction database integration suite | Passed on disposable local PostgreSQL, including 52 comparisons |
| Strict focused TypeScript checks for merchant cache and transaction integration | Passed |
| Scoped Biome checks and committed diff whitespace checks | Passed |
| Independent code review | Cache/data/SQL review found no actionable issues; mobile drawer finding was fixed and regression-tested |

Commands, from `apps/web` unless otherwise specified:

```powershell
.\node_modules\.bin\vitest.cmd run lib/wealth/read-scopes.test.ts lib/wealth/scope-route.test.ts lib/wealth/client-scopes.test.ts lib/wealth/route.test.ts lib/wealth/record-detail.test.ts lib/wealth/resource-identifiers.test.ts lib/transactions/merchant-logo-access.test.ts
.\node_modules\.bin\vitest.cmd run --config vitest.components.config.mts lib/components/navigation-links.test.tsx lib/components/query-cache-isolation.test.tsx lib/components/mobile-navigation.test.tsx
# From packages/database:
node --conditions=react-server --import tsx --test tests/merchant-logo-cache.test.ts
# With TRANSACTION_FEED_TEST_DATABASE_URL pointing only to disposable local transaction_feed_test:
pnpm test:transaction-feed
# From repository root:
node node_modules/typescript/bin/tsc --ignoreConfig --noEmit --skipLibCheck --module preserve --moduleResolution bundler --target es2022 --esModuleInterop packages/database/merchants/logo-cache.ts packages/database/tests/merchant-logo-cache.test.ts
```

Signed-in development-browser checks covered Transactions, Accounts, Liabilities, Investments and History. Pages rendered real data or their real empty states. No browser-console or Next.js runtime errors were reported. At phone width, navigating from the mobile drawer closed it, focused the toggle, and produced equal document client/scroll widths (375 px). The temporary viewport override was reset and the original Transactions page restored.

Browser network capture stopped reporting reliably after a reload. The apparent zero-request transition was therefore not accepted as network evidence. Cache reuse/isolation is established by regression tests; production network traces remain a deployment check.

### Broader checks that are not green

- Full unit run during implementation: 837 passed, one skipped, one failed. The failure was the existing emoji rule-condition expectation in `lib/transactions/rule-conditions-backend.test.ts`.
- Full component run during implementation: 65 files passed, 17 failed; 451 tests passed and 25 failed. Failures include unresolved `@repo/setup/license/schema` and font imports, missing canvas/observer support, and unrelated component fixtures/assertions. These runs occurred while other work was changing the checkout.
- Full web/database type checks failed in paths outside this change: missing dependencies/exports and existing fixture typing, plus database holiday/suburb scripts. They are not claimed clean.
- Production build was attempted with `STASH_NEXT_DIST_DIR=.next-performance-check` and `node node_modules/next/dist/bin/next build`. It failed because the shared PostCSS configuration could not resolve `@tailwindcss/postcss` from the web application. No successful production build or deployment is claimed.
- Final React Doctor changed-source scan completed with score 70/100 and four warnings in concurrently modified `packages/design-system/components/extend/pdf-editor-panels.tsx`. No finding referenced the caching, wealth scopes or navigation changes.

Build log: `%TEMP%/stash-performance-build.log`. Typecheck log: `%TEMP%/stash-wealth-scopes-web-typecheck.log`. React Doctor log: `%TEMP%/stash-performance-react-doctor-final.log`.

## Supabase advisors

Post-migration security checks returned only 68 informational [RLS-enabled tables without policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), consistent with the inspected server-service architecture. Adding permissive browser policies would change the security model and was not done.

Performance advisors reported one [unindexed foreign key](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys) on `liability_observation(user, liability_id)`, 30 [unused-index notices](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index), and an [absolute Auth connection allocation notice](https://supabase.com/docs/guides/deployment/going-into-prod). None was an observed cause of the measured transaction-feed cost. Unused-index notices alone are not sufficient grounds to remove indexes.

## UI delivery checks

Antislop was applied during implementation, as requested. This work retains the existing visual direction; it does not generate a new visual design, brand assets, typography, colors or marketing claims. Visual-generation dials and decorative-technique gates are therefore not applicable.

- PASS, functional scope: real sidebar destinations use the framework router; tests cover every sidebar destination, native anchor attributes, refs and modified clicks.
- PASS, responsive/keyboard scope: the mobile drawer closes on page changes and restores focus in both the regression test and the signed-in phone-width check; measured horizontal overflow is zero.
- PASS, data states: existing loading/empty/error behavior is preserved; real loading and investment-empty states were observed, and query/API failures are covered by tests.
- PASS, evidence: database timings, cache-fetch counts and test totals above come from executed checks; production speed and full-build success are not asserted.
- PASS, implementation scope: changes are source edits using existing components, with no new decorative UI, fabricated content or placeholder controls. This is not a whole-application accessibility or visual certification.

## Commits and follow-up

- `0b0d5ab` `fix(apps/web): isolate query caches by authenticated account`
- `a03f15a` `perf(apps/web): scope wealth reads to each page`
- `f5c82f7` `perf(packages/database): cache authorized merchant artwork reads`
- `924e4d3` `perf(packages/database): reduce transaction feed processing cost`
- `6eeff4a` `perf(apps/web): preserve client caches during sidebar navigation`
- `2024980` `fix(apps/web): dismiss mobile navigation after page changes`

Resolve the existing build/typecheck failures before application deployment, then capture deployed warm/cold navigation timings and API p50/p95 alongside database timings. Verify function placement relative to Tokyo before considering any infrastructure move. Neither caching nor fewer queries removes the latency of a required first read.

The disposable PostgreSQL process is stopped. Automatic approval review rejected recursive cleanup even after verifying its exact path, absence of running processes and absence of reparse points. Synthetic test files remain in `%TEMP%/stash-transaction-feed-pg-18365980873b4074be25366e50f98ae3`; no production data was copied into that directory.
