# October platform implementation checkpoints

Source of truth: [../plan.md](../plan.md). `open-matching.md` is explicitly excluded.

## Latest resume point — 2026-11-02

The web acceptance repairs are committed in 90d256b and validated (712 component
tests, 11 setup/auth proxy tests, web typecheck and scoped Biome). See
12-web-acceptance.md. Currency calculation foundation 22a0925 and persistence
migration cbf5364 are also committed. Existing allocations/planning amounts retain
AUD, with separate saved planning and savings choices per currency. All 14
migration tests passed; the local automatic upgrade now verifies 16 migrations.
See 13-currency-support.md for exact evidence and remaining currency work.

Effective reporting currency is now connected to readers, allocation/planning
commands and snapshots (checkpoint13 runtime stage). Validation: 1,563 web unit
tests, 390 server tests, three rollback-only PostgreSQL currency scenarios, both
type checks and scoped Biome pass. User WIP remains excluded.

Backend runtime commit: 3611f00. Public currency context, report cache isolation
and shared form defaults are committed in f479c7f; all 718 component tests pass.
The local Portless route store now has a version-pinned Windows process-liveness
fix and two regression tests; see checkpoint11 for the route repair and evidence.
Budget display, allocation/item forms, goal funding and bills metrics now use
their report/record currencies (e04c36a); 65 unit and 73 component checks pass.
Wealth and cash-flow report displays are also complete, with 54 component checks,
16 unit checks, typecheck and scoped Biome passing. Next: connect
remaining form defaults and planning, then
validate mixed-currency UI workflows. Full
AUD/NZD/USD support is explicitly required by the source plan but is not complete
yet. Employment/manual-loan defaults and existing bill-rule fallback are now
connected and validated (43 component cases). Asset/metal currency preservation
also passes component, API and rollback-only database checks. Planning and settings
copy are now connected, with 20 component/23 finance checks and live browser
verification passing. Next are full currency acceptance suites. Notification deployment audit and
updated-container/final checks remain.

The local-development follow-up is committed: b4a0ee9 restores `pnpm dev` from
apps/server through HTTPS Portless and repairs the verified local migration issues;
ae1ee26 adds actual startup progress, migration counts, approximate remaining time,
retry states and automatic readiness handoff. See 11-local-development.md and
11-startup-progress.md for current evidence. The local instance is running at
`https://web.stash.localhost`; preserve it during isolated verification.

The proprietary workers now live in `C:/Users/bradley/Projects/stash-pro/workers`,
tracked by the separate Stash Pro repository. The prior notification-adapter files
are already tracked there. The older paragraphs below are historical and do not
prove current completion. Resume from checkpoint13, then the notification
deployment audit, updated-container smoke and requirement-by-requirement review.
Docker Desktop was stopped
at the latest check. Do not mark the overall goal complete yet.

## Recovery instructions

Work on `codex/october-platform` in `C:\Users\bradley\Projects\stash`. The starting commit was `0c4cacc`; the working tree was clean. Read this file and the latest numbered checkpoint, inspect `git status` and recent commits, and resume the first unfinished stage. Never interpret a planned check as a passing check. Preserve unrelated concurrent edits. Commit each coherent completed stage using Conventional Commits.

The user explicitly authorizes autonomous implementation, package installation, conservative design decisions, and no clarification questions. Keep the existing auth/setup page design. They will build the Pro marketing/account/subscription UI in `apps/pro`; this task provides the services/contracts it needs. Do not implement transaction matching contributions from the excluded document.

## Design decisions

- Keep the existing `apps/server` location for the Fastify core. It owns public port 6350 and all `/_core/` endpoints. All other paths retain Next.js behavior, including streaming, uploads, auth callbacks, and static assets. A supervised Next standalone process on loopback in the same app container preserves Next's supported production packaging.
- The final deployment has one Stash app container and one PostgreSQL container. Core owns migrations, runtime service lifecycle, recovery, health, and shutdown. Reuse the existing transactional, advisory-locked, checksum-checked migration runner; never replay or edit applied migrations.
- Separate job execution from HTTP. Persist schedules, enablement, run requests, and results. The settings UI can request a job run through authenticated administration; no public cron execution routes or cron secrets remain in the final deployment.
- Reuse instance configuration, admin authorization, encrypted credential handling, and existing settings controls. Environment overrides remain authoritative, including false, zero, and empty secrets.
- Backups stream a PostgreSQL dump and persistent application files into a compressed archive. Publish only complete archives, serialize writers, keep five successful local backups, default to authenticated encryption, and provide a separately downloadable recovery key. Remote replacement must succeed before deleting the previous remote backup.
- Pro activation uses the existing Supabase schema after inspection, atomic one-instance-per-subscription enforcement, credentials persisted under `/data`, and fingerprint-bound requests. An hourly check reports connectivity/licensing problems without erasing local entitlements during an outage. Worker access is always checked remotely.
- Heartbeats run each minute; remote outage detection uses the five-minute threshold and deduplicates notifications. Only non-sensitive health/version metadata leaves the instance.
- Logo contribution defaults on and is configurable. Contribute only logo identity/image information, never financial transaction payloads. Validate and bound image retrieval/processing; protect ingestion and cache lookup from abuse and SSRF.
- Proprietary workers live under `workers`. Read live schemas/configuration before writing migrations or deploying. Record external setup/deployment limits accurately; do not invent credentials or silently send notifications to real users during tests.

## Stages

- [x] 00: Inspect source plan, existing scaffold, migration/setup boundaries; record design and recovery ledger.
- [x] 01: Fastify core foundation: `/_core` routing, raw Next delegation, startup migrations, readiness/maintenance/recovery, secure errors/origins, bounded shutdown. Validate injected routes, real proxy streams, failed/recovered initialization, and core typecheck/build.
- [x] 02: Internal job runtime: migrate all `apps/api` jobs and tests, persist scheduling/admin commands/results, prevent overlaps, handle errors/timeouts/shutdown, retain manual execution and enablement. Validate existing domain suites and scheduler behavior.
- [ ] 03: Local backup service: compression, consistent dump/archive, encryption/recovery key, rotation, schedules, admin list/create/download and restore documentation. Test round-trip, interrupted writes, locking, retention, traversal, and permissions.
- [ ] 04: Pro activation and entitlement worker: inspect live schema, add versioned migrations and atomic activation/auth functions, implement revocation checks and data API worker with bounded inputs. Test concurrency, reuse, revoked keys, ownership, and dataset contracts.
- [ ] 05: Instance Pro service: durable stable identity/credentials, activation, hourly checks, one-minute heartbeat, provider selection and cached/outage behavior. Test restart identity and secret redaction.
- [ ] 06: Remote backup and uptime services: authenticated upload/replacement, encryption metadata, one-backup retention, heartbeat persistence, outage/unhealthy alert deduplication and notification integration. Validate failure/retry paths without sending real alerts.
- [ ] 07: Logo cache and opt-out contributions: brandimage/ingest workers, image validation/normalization, instance lookup/contribution integration, bounded retries/privacy settings. Exclude matching algorithms and transaction contributions.
- [ ] 08: Complete existing `/auth` first-run workflow and administrator settings for jobs, services, backups, Pro activation, contribution preference. Preserve design; test authorization, validation, loading/error states and responsive flows.
- [ ] 09: Consolidate Docker/dev tooling and docs, remove retired `apps/api` after all consumers migrate, automatic upgrades and persistent `/data`, custom DNS/cache and notification service lifecycle. Build and run container smoke/upgrade/recovery/backup tests.
- [ ] 10: End-to-end review against every requirement, focused security/quality review, type/lint/test/build verification, live schema/configuration checks and final recovery ledger.

## Validation ledger

Stage 01 and the process supervisor are implemented, tested, and reviewed; see 01-runtime-foundations.md. Backup helpers/controller are reviewed and committed; full integration remains in progress. Pro activation/remote/heartbeat worker source is committed and independently reviewed in its separate repository; no live migration or deployment has occurred. Initial web unit failures were repaired with focused regression checks; the full suite must be repeated during final validation.

## Current work

As of 2026-10-30, internal jobs, local/remote backup services and administration, Pro identity/monitoring, legacy product-key encryption, and first-run provisioning are committed and reviewed. Setup UI review fixed timezone selection in bb56472; root logo review/fixes are e237e64 with persisted checkpoint61d36a4. Backup privilege regression7ebb80f uses the owner connection for full dumps while preserving the restricted runtime role. Production composition now connects Pro pricing and shared logos; compiled registration/authorization and native backup integration pass. Latest full server suite:305 passed, one Windows-only symlink skip. See the numbered checkpoints for exact validation and outstanding deployment prerequisites.

Market fixes59563c2 are independently approved. Web compatibility25bb147 cleared all12 web type errors. The combined Docker image and two-container topology now pass a real disposable-stack smoke, including encrypted native backup through Linux maintenance and restart persistence; see09-container-runtime.md. Independent review fixed combined web readiness before the final smoke. API retirement is committed7624279, combined Docker c4dc070. Preserve concurrent user CSS, font removals, pnpm-lock.yaml and turbo.json changes.

Administrator licensing notifications are reviewed, wired and committedbc24fec. Recovery foundations are reviewed and committed: restricted archive stagingc0f0d92, trusted migration prefixes1208a7c, explicit credential rekeying2e1c97c, restricted reads d941f63, journaled files/transactional marker2a286fd, trusted reconstructiond482ca4, isolated targetsb2cdc75. Startup reconciliation is independently reviewed and tested; see08-recovery-startup.md. Reconstruct data through installed schemas; never promote archived executable SQL or run it as the database owner.

Startup reconciliation33e6d6d and recovered-state finalizationcc6d51b are committed. HTTP/UI/shared recovery contracts96e1675 are independently approved and committed. Real upload/Pro orchestration, trusted reconstruction/promotion and interrupted-resource cleanup are now implemented and reviewed; see08-recovery-service.md for actual validation and the concurrency bugs reproduced/fixed during review.

JWT restore generation hardening is a separate slice in progress: an independent private random epoch will invalidate old signed cookies even when AUTH_SECRET is reused. Docker full-restore smoke is drafted but still requires a rebuilt image and actual execution. Browser/render checks, the web's current Pro entitlement display source, live worker configuration/deployment prerequisites and final end-to-end requirement review remain. Do not mark the goal complete based on source/unit checks alone. `open-matching.md` remains excluded.
