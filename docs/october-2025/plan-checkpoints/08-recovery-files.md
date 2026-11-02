# Journaled file recovery and commit evidence

Implemented building blocks; restore orchestration and HTTP/UI are still incomplete.

`services/recovery/files.ts` stages data inside each configured storage/application
root so final renames remain on the same filesystem, including mounted directories.
It never renames the mount point. An external private journal records root and
workspace identities before writing workspace contents. Per-entry records retain
original and replacement identities; interrupted renames can be rolled back without
relying on a last-completed-step counter. Committed and rolled-back cleanup decisions
are durable before recursive cleanup, and partial cleanup resumes after restart.

The caller must serialize operations and stop all writers before installing files.
It must then resolve the matching database commit marker before choosing complete
or rollback. `application/pro` is preserved by a case-insensitive portable comparison,
so archived credentials cannot replace the current instance identity. Case aliases
across source/live names are rejected before installation, preventing Windows rename
overwrites of retained originals. Links, special files, overlapping/root paths,
unexpected live entries, changed identities, excessive counts/sizes and insufficient
space fail closed. Cancellation is checked during copying, scans and journal writes;
rollback/cleanup intentionally finish independently of the cancelled request.

`MaintenanceError('recovery_required')` keeps the web process, proxy, jobs and lifecycle
paused when a restoration cannot reconcile its commit or rollback. This takes
precedence over request cancellation. Ordinary snapshot failures still resume using
the existing behavior. Startup reconciliation must be wired before restore is enabled.

Migration 0014 adds owner-only `stash.recovery_commit`. Its operation UUID commits in
the same database transaction as restored rows. The normal `stash_app` role cannot
read or mutate it. `recovery/commit.ts` refuses accidental autocommit, permits retry
of the same operation and refuses overwriting evidence with another operation ID.
Recovery data copying must exclude this table and `schema_migration`.

Validation on 2026-10-30:

- Independent file review reproduced and repaired four findings: post-cancellation
  journal work, loss of the internal marker during interrupted cleanup, a preserved
  Pro directory case-alias bypass, and ordinary filename aliases overwriting rollback
  data. Permanent native regressions cover all four.
- Files and maintenance tests: 18 passed on Windows; server typecheck and scoped
  Biome passed. A temporary bundled file suite ran in Linux Node 24 Docker: 11 filtered
  filesystem cases passed. Cancellation cases were excluded from that portable run
  because one invokes the checkout's TS loader; both passed natively on Windows.
- Independent marker review and native PostgreSQL marker test passed, including
  rollback, reconnect persistence, same-ID retry, different-ID refusal, autocommit
  refusal and runtime-role SELECT/DELETE denial.
- All 12 native migration tests passed after adding 0014. No live application database
  was modified; all database tests created and removed disposable databases.

Next: compose trusted reconstruction/rekeying and upgrade; hold the first-admin lock
while checking that the destination remains unconfigured; install files and commit
data plus marker; reconcile the journal before startup migrations/readiness; connect
bounded upload/Pro retrieval and the existing first-run restore screens. Do not
interpret these primitives as a completed restore implementation.
