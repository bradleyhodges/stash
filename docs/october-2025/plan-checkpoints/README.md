# October platform implementation checkpoints

Source of truth: [../plan.md](../plan.md). **`open-matching.md` is excluded.**

## Completed — 2026-11-02

The core deployment, jobs, local/remote backup and restore, first-run setup, Pro
clients and workers, logo contributions, AUD/NZD/USD support, and local development
follow-up are implemented and committed. Hosted uptime delivery is now deployed
with a verified sender and private heartbeat binding. Both scheduled workers have
successful live invocations; provider simulation and idempotency checks pass.

Read [14-final-acceptance.md](14-final-acceptance.md) for the current requirement
matrix and [15-hosted-notification-delivery.md](15-hosted-notification-delivery.md)
for the resolved hosted-delivery gap and final image acceptance. Older numbered files
are chronological records; their unfinished-work statements can be superseded by
later checkpoints. Do not replay migrations based on an old checkpoint.

Current source commits:

- Stash platform implementation: 83184c4, on codex/october-platform. This fixes
  Goals/Super currency labels. Concurrent commits 3aa9cf28, 0485a721 and 7aaba7c4
  subsequently updated Overview; preserved, with 35 affected component checks and
  web typecheck passing. Final image source metadata is ae4e2000; later root changes
  are checkpoint documentation only.
- Stash Pro: 77fc8c2, in C:/Users/bradley/Projects/stash-pro, on its existing
  main branch. The notification adapter honors paid additional-instance capacity,
  is included in release checks, and is deployed with its private service binding.
- Nothing was pushed or published as an application image.

## Local development follow-up — complete

Run pnpm dev from apps/server (root and the old web command delegate there).
The instance is running at **https://web.stash.localhost**. Preserve this process
while using disposable environments for verification.

- b4a0ee9: server-root Portless startup and evidence-based local migration repair.
- ae1ee26: actual startup checklist, progress bar, migration counts, approximate
  remaining time, retry countdown and automatic ready-page handoff.
- 8e121b5: version-pinned Portless Windows process-liveness fix.
- Latest HTTPS checks: core ready 200, web health 200, startup 100%, 16/16 updates
  checked, all four tasks complete. Browser checks preserved the signed-in session.

See [11-local-development.md](11-local-development.md) and
[11-startup-progress.md](11-startup-progress.md). Another protected launcher has
previously replaced the web route with a non-listening port. If a future Portless
502 appears, verify the current route/process before repairing only that entry;
do not kill unknown protected processes or overwrite the separate Pro route.

## Latest validation

- Full web unit suite at 0f347cf: **1,576 passed, 24 skipped, zero failures**.
- Full web component suite at 0f347cf: **774 passed, zero failures**.
- Subsequent two-label correction: seven focused component checks, web typecheck
  and scoped Biome pass. No broad-suite rerun is claimed after this bounded fix.
- Concurrent Overview update: all 35 affected currency/cash-flow/Overview component
  checks, 18 Overview calculation tests and web typecheck pass. Earlier full-suite
  results predate this update.
- Final production image at ae4e2000: built successfully; full disposable PostgreSQL 18
  startup, encrypted backup/download, restart, streamed restore, original-password
  login and old-session invalidation smoke passed. This image includes the final
  currency labels and concurrent Overview changes. No image was published.
- Current Linux supervisor/maintenance/health/credential checks: **27 passed**.
- Network/DNS/cache tests: **29 passed**.
- Latest full server suite from checkpoint13: **390 passed, one Windows symlink
  skip**. Currency migration, database integration and typechecks are recorded there.
- Hosted notification unit/PostgreSQL/native workerd checks at Pro f65efcb:
  **21 passed**, typecheck, scoped Biome and dry-run bundle pass. Hosted cron and
  one official Resend simulation also pass; no real recipient was contacted.

## Recovery and ownership rules

The user authorizes autonomous implementation, installation, conservative choices,
reviewable commits and no questions. Initial root commit was 0c4cacc. Read the
latest ledger, inspect both repositories' status, and continue only unfinished work.
Commit coherent changes with Conventional Commits. Checkpoints are intentionally
ignored by the general docs rule, so add these specific files with git add -f.

Preserve unrelated root CSS/font removals, dropdown/Kumo styles, design-system
package/hook work, dependency lockfile changes, Turbo edits and the old untracked
component report. Preserve Stash Pro marketing/page/assets/package/lockfile work.
Do not sweep them into feature commits. Workers now belong to the separate
Stash Pro repository; do not recreate the retired root workers folder.

Applied migrations are immutable. Startup verifies checksums and uses a restricted
runtime login with a separate migration/backup owner connection. Environment values
remain authoritative, including false, zero and empty secrets. Use random disposable
databases/containers or rollback-only fixtures; never replace user records for tests.

## Stage status

- [x] 00: Discovery, architecture and recovery ledger.
- [x] 01: Fastify core, /_core/ authority, Next delegation and supervision.
- [x] 02: Persisted internal jobs, schedules, authenticated commands and history.
- [x] 03: Encrypted/compressed local backups, recovery keys, five-archive rotation.
- [x] 04: Pro activation, fingerprint-bound authorization and market-data workers.
- [x] 05: Durable Pro identity, hourly entitlement checks and minute heartbeats.
- [x] 06: Remote backups and hosted uptime notifications implemented; verified
  sender, private worker, heartbeat binding and successful scheduled delivery checks.
- [x] 07: Shared logo cache, bounded provider ingestion and opt-out integration.
- [x] 08: Existing setup/auth design wired to provisioning and safe recovery;
  administrator settings for jobs, services, backups and Pro.
- [x] 09: Combined app/PostgreSQL deployment, API retirement, lifecycle/DNS/cache,
  operator docs, production build and full recovery smoke.
- [x] 11: Server-root Portless development, local migration repair, startup progress.
- [x] 12: Setup/settings interaction acceptance repairs.
- [x] 13: AUD/NZD/USD reporting, persistence, forms and planning acceptance.
- [x] 10/14/15: Requirement audit, available validation and hosted-delivery setup
  complete. Final production image and full disposable recovery smoke pass.

## Acceptance boundaries

Paid-account lifecycle and remote backups were exercised with isolated SQL/native
runtime/injected transports, without consuming a real customer's product key or
replacing their archive. The actual provider check used Resend's simulation address.
The private backup bucket is configured; the effective project-wide Storage upload
quota was not independently established and may be below the app's 512 MiB ceiling.
These are validation/deployment boundaries, not unfinished implementation items.
