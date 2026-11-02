# Live startup progress — 2026-11-02

Companion local repair commit: b4a0ee9 (`fix(server): restore local development through Portless`).

## Implementation

- Core now owns a typed startup-progress snapshot for connectivity, recovery
  reconciliation, migration checks/applications and web readiness.
- The existing transactional migration runner reports completed work without
  exposing migration filenames or SQL. Unknown historical checksum changes remain
  rejected; progress cannot unlock requests before transaction success.
- Supervised production/development startup waits for the real Next `/health`
  response. Web compilation retries do not replay successful migrations.
- Public `GET /_core/startup/status` remains readable before schema readiness and
  during maintenance. Responses are uncached and contain no secrets/raw exceptions.
- The dependency-free startup page has a real progress bar, active/completed/waiting
  checklist, update counts, elapsed time and approximate time remaining. Estimates
  use migration throughput rather than equating quick connection checks with slow
  updates. Unknown estimates remain unknown; failures show the real retry countdown.
- Same-origin single-flight polling has a seven-second request deadline, one-second
  cadence, slower hidden-tab cadence, reconnect text and page-exit cancellation.
  Ready status reloads the original URL. No application assets are needed.
- Exact SHA-256 CSP hashes authorize the immutable bundled script/style. No
  `unsafe-inline`, untrusted HTML interpolation, CDN dependency or client mutation
  endpoint was introduced. Includes dark mode, reduced motion and native progress
  semantics, plus a no-JavaScript refresh explanation.

## Validation actually run

- `pnpm test` in apps/server: 389 pass, one Windows symlink skip, zero failures.
- `pnpm typecheck` and `pnpm build` in apps/server: pass.
- After estimate/retry refinements, focused lifecycle/server/startup/dev tests:
  23/23 pass; server typecheck pass.
- Migration integration suite: 13/13 pass against disposable local databases.
- Supervisor suites: 11 pass, seven POSIX/Linux-only skips on Windows. New Windows
  descendant-termination regression passes. Current Linux rerun now passes all 27
  supervisor/maintenance/health/credential cases; see checkpoint14.
- Scoped Biome across the changed runtime, scripts and tests: zero findings.
- Actual `pnpm dev` from apps/server registered HTTPS Portless, applied/verified local
  migrations and served the existing authenticated dashboard. Verified certificate
  using the existing Portless CA, without disabling TLS verification.
- HTTPS `/_core/health/ready` returned 200; `/_core/startup/status` returned ready,
  100%, all four tasks complete and 15/15 checks; proxied `/health` returned 200 OK.
- A temporary loopback-only fixture used the actual server/progress page with
  injected delayed work. Browser verified live increments and calibrated estimates,
  desktop layout and a 390x844 viewport with no horizontal overflow. The page
  automatically navigated to the ready fixture output without a manual refresh.
- A transient browser observation timeout was retried against the same tab; DOM
  inspection confirmed `Startup handoff verified`. No production delay/test routes
  were added. The temporary viewport override was reset.

## Current scope and follow-up

This completes the user's local startup/Portless/progress follow-up. The broader
October platform goal is still active. Its outstanding notification deployment
configuration is recorded in checkpoint14. Web acceptance, currency work, the final
Docker image smoke and requirement audit have since passed. Preserve unrelated
concurrent work. `open-matching.md` is still excluded.

Current-source refresh discovered the proprietary workers have moved to
`C:/Users/bradley/Projects/stash-pro/workers`, tracked by the separate `stash-pro`
repository (not a nested workers repository). Its notification adapter files are
already tracked and have no working changes. Do not recreate the old Stash workers
folder or recommit old worker snapshots. Inspect current Stash Pro instructions,
source/history and live deployment state before continuing that audit. Preserve
its concurrent marketing-page changes.
