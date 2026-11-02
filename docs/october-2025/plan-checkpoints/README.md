# October platform implementation checkpoints

Source of truth: [../plan.md](../plan.md). **`open-matching.md` is excluded.**

## Latest resume point — 2026-11-02

The core deployment, jobs, local/remote backup and restore, first-run setup, Pro
clients and workers, logo contributions, AUD/NZD/USD support, and local development
follow-up are implemented and committed. The remaining operational gap is hosted
uptime email delivery: its private worker and heartbeat binding are not deployed,
and an explicitly configured verified sender is unavailable. Do not claim that
hosted uptime emails are live or mark the overall goal complete on that basis.

Read [14-final-acceptance.md](14-final-acceptance.md) for the current requirement
matrix, fresh validation, external gap, and exact next steps. Older numbered files
are chronological records; their unfinished-work statements can be superseded by
later checkpoints. Do not replay migrations based on an old checkpoint.

Current source commits:

- Stash platform implementation: 83184c4, on codex/october-platform. This fixes
  Goals/Super currency labels. Concurrent commits 3aa9cf28, 0485a721 and 7aaba7c4
  subsequently updated Overview; preserved, with 35 affected component checks and
  web typecheck passing. Latest platform ledger commit is a254742d plus this refresh.
- Stash Pro: f65efcb, in C:/Users/bradley/Projects/stash-pro, on its existing
  main branch. The notification adapter now honors paid additional-instance
  capacity. ac00f33 includes it in the worker release checks.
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
  checks and web typecheck pass. Earlier full-suite/image results predate this update.
- Production image at 0f347cf: built successfully; full disposable PostgreSQL 18
  startup, encrypted backup/download, restart, streamed restore, original-password
  login and old-session invalidation smoke passed. The image predates the two-label
  fix; no final image publication was requested or performed.
- Current Linux supervisor/maintenance/health/credential checks: **27 passed**.
- Network/DNS/cache tests: **29 passed**.
- Latest full server suite from checkpoint13: **390 passed, one Windows symlink
  skip**. Currency migration, database integration and typechecks are recorded there.
- Hosted notification unit/PostgreSQL/native workerd checks at Pro f65efcb:
  **21 passed**, typecheck, scoped Biome and dry-run bundle pass. No email sent.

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
- [ ] 06: Remote backups and uptime source complete; hosted email sender/worker/
  binding provisioning remains. Paid live-account paths were not exercised.
- [x] 07: Shared logo cache, bounded provider ingestion and opt-out integration.
- [x] 08: Existing setup/auth design wired to provisioning and safe recovery;
  administrator settings for jobs, services, backups and Pro.
- [x] 09: Combined app/PostgreSQL deployment, API retirement, lifecycle/DNS/cache,
  operator docs, production build and full recovery smoke.
- [x] 11: Server-root Portless development, local migration repair, startup progress.
- [x] 12: Setup/settings interaction acceptance repairs.
- [x] 13: AUD/NZD/USD reporting, persistence, forms and planning acceptance.
- [ ] 10/14: Requirement audit and available validation complete; final operational
  acceptance remains open for hosted uptime delivery configuration.
