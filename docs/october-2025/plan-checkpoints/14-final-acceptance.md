# Final plan audit and acceptance — 2026-11-02

**Final update:** checkpoint15 resolves the hosted sender/worker/binding gap below,
verifies successful live schedules and provider simulation, and records a rebuilt
current image with a passing full restore smoke. The gap descriptions in this file
are historical observations before that deployment, not remaining work.

Root source: `83184c4`, branch `codex/october-platform`. Separate Stash Pro source:
`f65efcb`, existing `main` branch. User changes remain excluded from commits.
`open-matching.md` has not been implemented.

While the ledger was being committed, concurrent commits `3aa9cf28`, `0485a721`
and `7aaba7c4` changed Overview and its tests. They were preserved. A fresh focused
run of wealth-report-currency, cash-flow-currency-plots, cash-flow and overview
component files passed all **35 tests**; web typecheck also passes. The Goals/Super
currency regression remains present. Earlier full-suite and image results below
predate these concurrent changes; do not attribute them to the new Overview.

## Requirement matrix

| Source-plan requirement | Implementation and evidence | Outcome |
| --- | --- | --- |
| One app container plus PostgreSQL | Fastify public authority, supervised loopback Next, Dockerfile/docker-compose.yaml; checkpoints01/09 | Implemented; fresh production build and smoke pass |
| `/_core/` routes and unchanged Next routing | Core proxy tests and actual setup/login/health through container and HTTPS Portless | Implemented |
| Internal jobs replacing HTTP crons | Nine registered schedules; persisted enablement, versioned schedule edits, idempotent run/cancel commands, paged history; apps/api retired | Implemented; checkpoints02/09 |
| Automatic upgrade migrations | Transactional advisory lock, immutable checksums, narrow verified historical-hash compatibility, separate runtime/owner roles | Implemented; local 16/16 checks and fresh/container restart checks pass |
| Services, maintenance, health and shutdown | Core-owned backup/Pro/recovery/logo resources, drain/cancellation, independent unhealthy heartbeat path | Implemented; 27 current Linux checks pass |
| Custom DNS and caching | Configured network package used by core services/jobs; bounded TTL/LRU, pending work and shutdown | Implemented; 29 network tests pass |
| Local backups and schedules | Native consistent dump, streaming gzip, default authenticated encryption, separate recovery key, five-archive rotation, admin downloads, daily/weekly/monthly presets | Implemented; encrypted backup/download/restart smoke passes |
| Restore useful backups safely | Bounded authenticated staging, trusted schema/data reconstruction, credential rekeying, journaled file promotion, session invalidation, uploaded/Pro first-run recovery | Implemented; fresh full restore/login/restart smoke passes |
| Remote Pro backups with one current archive | Fingerprint-bound auth, leased upload/hash verification, atomic replacement, delayed cleanup, previous backup retained on failure | Implemented; SQL/native/injected transport tests; no real customer's backup replaced |
| Activation and paid instance allowance | Atomic activation, fingerprint/credential proof, actual metadata, live revocation checks, additional-instance capacity | Implemented; current separate Pro source and SQL tests |
| Durable identity and hourly checks without outage lockout | Private atomic state/cross-process lock, preserved confirmed entitlements and safe admin issue notifications | Implemented; checkpoints05/06 |
| Pro crypto/FX/metals APIs | Protected worker contracts with explicit currencies/units/dates and cached market/metals job integration | Implemented; checkpoint05/10; no live paid-account acceptance claim |
| Minute heartbeats; five-minute offline/unhealthy alerts | Minute monitor/remote cron, persisted incidents/dedupe, private email adapter and durable delivery ledger | Source complete; **hosted sender/worker/binding provisioning remains** |
| Shared logos and default-on opt-out contributions | Domain/hash only, fixed providers, bounded image normalization/cache, explicit environment-false honored, no transaction payloads | Implemented; checkpoint07/10, including live public example.com logo round trip |
| Five requested worker domains | activation, entitlements, heartbeat, brandimage and ingest deployed/responding; minute heartbeat cron | Live evidence in 10-live-worker-runtime.md; private notification worker is separate and absent |
| Existing first-run design with functional setup/settings | Atomic first-user admission, CSRF, provider validation, provisioning/recovery, sign-in, timezone/interaction repairs | Implemented; UI/backend tests, browser acceptance and container setup/recovery |
| AUD default with NZD/USD | Readers/calculations/snapshots, currency-specific saved plans, isolated caches, pinned forms/scenarios, totals/charts | Implemented; checkpoint13. No implicit FX; Australian tax remains AUD-specific |
| Server-root Portless dev and local migration repair | Shared launcher, verified local ledger repair, Windows route-liveness patch, existing HTTPS URL/session | Complete; latest core/web health 200 |
| Startup progress, ETA and task list | Actual connectivity/recovery/migration/web phases, counts, approximate ETA, retries and automatic handoff | Complete; checkpoint11 desktop/390px browser evidence |
| Reviewable commits and recovery ledger | Conventional Commits in both owning repos and numbered checkpoints | Maintained; no pushes or application image publication |

## Fresh acceptance evidence

At root `0f347cf`, from apps/web:

- `pnpm exec vitest run --maxWorkers=2 --reporter=json --outputFile=.data/currency-acceptance-unit.json`:
  **1,576 passed, 24 skipped, zero failures**, success true.
- `pnpm exec vitest run --config vitest.components.config.mts --maxWorkers=2 --reporter=json --outputFile=.data/currency-acceptance-components.json`:
  **774 passed**, zero failures. Existing jsdom confirm/scrollTo warnings did not fail tests.

Production `docker build --build-arg APP_COMMIT=<full 0f347cf commit> -t stash:october-platform .`
passed. Image config: `sha256:2d63ab8a6567b5d7edba0ff4315d738722935b44e40ee6fcd937de2108c999e6`.
Manifest list: `sha256:cd527ecc7bac48a4f53f9915354d946afffaa9e9ab5b201dbf72d85444125794`.

`node docker/smoke.mjs stash:october-platform` passed all four phases:

1. Migrations, restricted role, first-run UI and route boundaries.
2. Encrypted native backup, authenticated download and supervised Next restart.
3. Container restart preserving database/checksums/credentials/local archive.
4. Streamed encrypted restore of data/files, original-password login, old-cookie
   rejection through core and Next, and post-restore restart.

Disposable synthetic containers/databases/volumes were removed. Build context
includes preserved user WIP; it was not committed by this task. Ignored local logs:
`.codex-docker-build.log`, `.codex-docker-smoke.log`.

Subsequent audit checks:

- `83184c4` fixes Goals/Super implicit AUD labels. NZD/USD regressions failed before
  repair; seven focused report component checks, web typecheck and scoped Biome pass.
  Syntax-tree audit inspected all 214 production money calls. Remaining one-argument
  calls belong only to the Australian tax calculator. The earlier image/full suites
  are not claimed to include this later bounded label fix.
- `pnpm test` from packages/network: **29 passed**, zero skips.
- Current Docker source mounted read-only into the image with `--network none`:
  `node --test docker/core-supervisor.test.mjs docker/maintenance-supervisor.test.mjs docker/runtime.test.mjs docker/database-credentials.test.mjs`:
  **27 passed**, zero skips, including Linux cases skipped on Windows.
- Local HTTPS using the OS certificate store: `/_core/health/ready` 200 ready;
  `/health` 200 OK; `/_core/startup/status` ready, 100%, four completed tasks,
  16/16 updates checked. The developer server remains running.

## Hosted notification audit and correction

Read-only Cloudflare inspection in account `665f3b6d58892332c3d5e9968d6e9a97`
found heartbeat deployed with its minute cron and database/policy secrets, including
seat prices. `stash-pro-notifications` and the heartbeat `NOTIFICATIONS` binding
are absent. No hosted sender/provider configuration was established.

Supabase `povjzlybledcbjhiqwup` has private `uptime_delivery` with zero records.
The accept/claim/ready/finish RPCs and private recipient function are installed;
normalized body digests match the reviewed source. Delivery execute grants are
restricted to postgres/service_role, with empty search paths and bounded locks.
**Do not reapply the delivery migration.**

The Pro application's existing Resend key is sending-only: read-only domain lookup
returned 401 `restricted_api_key`. No verified sender was available in inspected
configuration. No secret was displayed/copied and no email was sent.

The audit found that the private adapter omitted the newer seat-price policy,
potentially suppressing valid additional-instance alerts. Pro `f65efcb` validates,
deduplicates and forwards that policy on every RPC, rejecting malformed/overlapping
prices. Regression tests failed before the fix. All **21 notification checks** pass
afterward, including disposable PostgreSQL second-instance activation, admission,
readiness and suppression after seat removal, plus native workerd. Provider calls
are injected. Typecheck, scoped Biome and dry-run bundle pass. Pro `ac00f33` includes
the adapter in the four-worker build and adds explicit dev/deployment commands.

## Historical operational work — resolved in checkpoint15

1. Establish a verified hosted sending mailbox and intended Resend token. Do not
   guess a sender or reuse a self-hosted instance's personal credentials.
2. Provision the private worker with matching Supabase/policy configuration,
   including seat prices, and its explicit sender/provider secret. The separate
   Pro guide `workers/pro-services/docs/uptime-notification-delivery.md` documents
   commands and retry/idempotency behavior. Keep routes/previews disabled.
3. Deploy the adapter and connect the heartbeat binding while preserving its
   existing routes/secrets/schedule/observability. Verify durable delivery without
   contacting real recipients unless that verification is authorized.

This gap cannot be resolved from the current sending-only credential or repository
configuration alone. All other requested source work and available acceptance
checks are complete. No real product key was consumed, paid account changed,
customer backup replaced, email sent, or application image published. Paid live-account
acceptance and effective Storage quota remain explicit deployment limits from
checkpoint10, not claims of end-to-end validation. The overall goal remains open.
