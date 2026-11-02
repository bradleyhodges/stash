# Shared logo cache and contribution

Worker source is implemented, committed and independently approved in the separate ignored `workers` Git repository. Commits: `0347a2a61ae4ca72d08d1a3884e4182e1c7ddaff` (`feat(logo-services): add verified shared logo cache`) and `ad88de5dcc88ffcd79295d344c91249f774fe0e8` (`fix(logo-services): retry transient Brandfetch misses`). No live migration/deployment has occurred.

`workers/logo-services/README.md` defines version 1 and exact canonical merchant-hash normalization. GET brandimage `/v1/logo` takes domain or merchantHash. POST ingest `/v1/logos` takes version/domain/provider and optional verified merchant hash; it never takes uploaded images, arbitrary URLs, names, credentials or financial information. Provider fetches are derived server-side; native Images decoding produces bounded WebP. Private PostgreSQL bytea publication atomically binds bytes/metadata/domain/hash aliases. Domain positives use bounded caching; ambiguous hash mappings fail closed and hash responses are not cached. Global/month/day/per-address budgets bound provider use, with conservative defaults below IconHorse hobby quota.

Independent review passed 17 original unit tests, two integration suites (isolated PostgreSQL concurrency/lease/quota/alias/access and real workerd native PNG/JPEG/WebP transforms), typecheck, lint and both dry-run builds. Review then found Brandfetch's documented 404 crawl_queued/site_unavailable responses were incorrectly terminal. Reproduced and repaired; both now return retryable 503 with fixed 60-second delay while genuine/unknown misses remain 404. Independent re-review passed all 18 tests, types/lint and approved body cancellation/lease release/no error reflection.

Concrete deployment prerequisites remain: Cloudflare Images account access returned 403; Brandfetch requires an API credential covering its documented redistribution agreement, and none was provisioned. IconHorse is an independent supported path. Read SCHEMA-CHANGE.md before applying the additive worker migration. Do not invent a generic legal confirmation flag or claim live service readiness from dry runs.

Root integration is implemented: default-on `is_logo_contribution_enabled` setting/migration0011, explicit environment-false override, server-side domain/hash lookup and non-Pro contribution adapters, private/bundled-logo precedence, business/bank/employer artwork fallbacks and authenticated owned-merchant endpoints. Pro credentials remain core-owned, and confirmed identity continues to count as Pro during licensing/connectivity issues so outages do not start contributions. The parent owns the final composition/index wiring and has verified compiled registration/authentication separately. Independent review and container/end-to-end validation remain; no matching contributions are in scope.

The core service enforces fixed origins, no redirects or forwarded credentials, a 64-KiB WebP/ETag boundary, bounded maps/concurrency/budgets, demand-driven retry cooldowns, request cancellation and shutdown drain. Hash aliases never enter a process image cache. Domain cache lifetime subtracts CDN Age and transfer time; the existing database logo writer receives the remaining lifetime instead of extending shared artwork to its legacy 30-day expiry. The owned-merchant query excludes deleted or other-user accounts/transactions and accepts only recognized enrichment/catalogue identity sources; raw transaction/customer names do not become hash lookups. Browser requests contain domain or public merchant ID, never names/hashes. See `apps/server/src/services/logos/README.md` for the exact runtime contract and limits.

Refreshed validation on 2026-10-30:

- `pnpm --filter server test`: 305 passed, one existing Windows symlink skip (306 total).
- `pnpm --filter server typecheck`: passed.
- `pnpm --filter server test:runtime`: build and built-artifact no-secret startup/liveness passed.
- `pnpm --filter server exec tsx --conditions=react-server --test tests/logos/*.test.ts`: 18 passed, including a real streaming response cancelled at its deadline.
- `pnpm --filter server exec tsx --conditions=react-server --env-file=../../packages/database/.env --test tests/logos/postgres.integration.ts`: passed against a temporary isolated database; fixture dropped afterward.
- `pnpm --filter @repo/database test:migrations`: 11 passed. Removed a duplicated 0011 test expectation introduced when the earlier concurrent changes were committed.
- `pnpm --filter @repo/database exec tsx --conditions=react-server --test tests/merchant-logo-policy.test.ts tests/instance-config.test.ts`: 12 passed.
- Two focused web logo component files: 10 passed. Scoped Biome check: zero findings.
- `pnpm --filter web typecheck`: blocked by 12 unrelated existing errors in transaction FeedRow typing, budget JSONValue typing, chart label position, document splits, PDF permission typing, ticking labels and map Source methods; no logo errors. Those files were not changed by this slice.

No live worker deployment, external provider request or production schema write was performed. Cloudflare Images access and provider account prerequisites above remain outstanding.
