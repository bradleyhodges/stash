# Runtime foundation progress - 2026-10-28

## Commits already landed

- `a398efc` - `fix(packages/network): adapt native fetch to Undici 8`. The old dispatcher failed five of nine native-fetch client tests. The fix uses Undici's public v1/v2 adapter and preserves handler receivers, stream completion, cancellation and accounting. No dependencies added.
- `fdad3e5` - `fix(packages/design-system): restore autocomplete scroll features`. Imports the existing DocumentScrollArea wrapper that implements the props already used; no visual redesign.
- `20658fa` - `feat(apps/server): establish resilient core runtime and Next proxy`. Buildable Node Fastify runtime, reserved namespace, raw Next proxy, minimal health/setup status, existing automatic migrations, recovery, bounded shutdown, injectable test seams and packaging docs.

## Independently repeated validation

- `pnpm --filter @repo/network test`: 28 passed.
- `pnpm --filter web typecheck`: passed after compatibility repairs.
- `pnpm --filter server test`: 17 passed before the additional encoded-path regression below.
- `pnpm --filter server typecheck`: passed.
- `pnpm --filter server test:runtime`: passed (includes build).
- `pnpm --filter server test:integration`: passed (built entry point bootstraps a new isolated database, migrations recorded, setup admin status verified, database removed).
- Core implementer reports scoped Biome clean and existing scroll-area component tests 2/2 passed.

## Supervisor slice

`docker/core-supervisor.mjs` runs core with the react-server condition and Next without it, sharing the container but using separate public/loopback listeners. It drains core before stopping the Next upstream, handles unexpected exits/spawn failure, tracks requested termination per child, and forces remaining children down after 25 seconds. It does not expose migration-only URL credentials to Next. Root Node minimum now matches the installed Undici requirement (22.19); validation used Node 24.22.

Spec and quality reviews approved after fixing an unexpected Next exit during core drain and adding independently bounded subprocess fixtures.

- `node --test docker/core-supervisor.test.mjs`: 9 passed, one POSIX-only test skipped on Windows.
- Docker Node 24 Linux run of the same suite: 10 passed, including real child failure and ordered POSIX drain.
- Scoped Biome formatting/check: passed.

This slice is not wired into Dockerfile/Compose yet. Those still need the complete job/service build before replacing the old API deployment. Core readiness currently covers PostgreSQL/migrations; combined Next readiness is an explicit integration-stage task.

## Review completed

- `8779b81` normalizes escaped delimiters before route classification; the reviewer reproduced maintenance/reserved-namespace protections over raw HTTP.
- `3db89ae` packages compiled crypto with migration sources. Plain Node migration tests verify existing plaintext and legacy encrypted credentials and idempotency.
- `4aee234` handles reset/half-open upgrade sockets, bounds and deduplicates setup reads while reserving database control capacity, and reports safe allowlisted diagnostic categories/codes.
- Final independent quality review approved all four findings. Reviewer repeated 24 core tests, typecheck, compiled runtime smoke, native migration credential reproduction, setup saturation, diagnostics redaction, and websocket failure checks.
- Implementer additionally ran three isolated PostgreSQL integration tests, build, and scoped Biome successfully. These use temporary databases and do not mutate the configured application database.

## Compatibility and baseline regression repairs

- `309b3cd` adds required recurrence arrays to isolated wealth-read database fixtures.
- `1069ec7` fixes hidden-from-Bills reminders to link to their visible Budget details, including mixed reminder batches, and mocks configuration correctly in notification tests.
- Focused suites: 50 tests passed; notification typecheck and scoped Biome passed. The complete web unit suite has not yet been repeated after the initial eight failures were fixed.

## Parallel proprietary work

Workers branch `codex/october-pro-services`, commit `2ec222ae0e8d6e9de7e11d0c7458bab1a4afabe9` implements activation/entitlements/market APIs and additive SQL. Agent reports 15 HTTP/unit tests, 15 isolated PostgreSQL checks, typecheck, lint and two Wrangler dry-run bundles passed. Independent review is in progress. No live schema change or deployment occurred. See workers/pro-services/README.md for exact client contracts and deployment configuration.

An accidental worker command resolved the parent formatting script. All 261 affected UI/design-system files were restored after verifying formatter equivalence or manually inspecting the two canonical-class differences. Git hashes verified original contents; no implementation work was discarded and no unrelated formatting is included.

## Next stages

1. Durable jobs and settings UI are now committed/reviewed; see 02-internal-jobs.md. Preserve apps/api until all consumers migrate.
2. Local backup controller is now committed/reviewed; see 03-backups.md for integration work.
3. Worker contracts are committed/reviewed; integrate Pro client/remote backup/heartbeat, complete existing setup/settings UI, logo services and final Docker integration.
4. Repeat the full web suite and final cross-service/container checks after integration.

## Consistent maintenance snapshots

The maintenance barrier is implemented and independently reviewed. It gates new mutations separately from health readiness; drains actual awaited core handlers, proxy work, durable jobs (excluding the backup itself) and lifecycle operations; privately pauses supervised Next and its descendant process group; and terminates/waits only for exact supervisor-tagged PostgreSQL sessions before capture. Capture cancellation must actually settle before Next resumes. Resume failure retains maintenance instead of exposing a partially restarted application. Progress/health and validated static reads remain available.

Shutdown review reproduced a disconnected mutation outliving resource closure. `maintenance.close()` now waits for tracked operations before resources close, and a real HTTP regression demonstrated failure before the fix and success afterward. Review approved with no remaining P1/P2 findings. Implementer validation: 241 server checks passed/one Windows skip before the added shutdown regression, typecheck/build, native PostgreSQL tagged-session quiescence, five connection-settings checks and 17 real Linux supervisor checks. Reviewer independently repeated focused runtime, Linux supervisor, connection settings and native SQL checks, then all six maintenance/controller/server tests after repair.

API and deployment contract is documented in apps/server/src/maintenance.md. Consistent snapshots require the supervised Linux runtime; external development Next instances fail explicitly. Other applications writing the same database/storage are outside this single-instance barrier. Docker/Compose wiring and parent service composition remain separate uncommitted integration work.
