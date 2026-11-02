# Local development repair — 2026-11-02

User follow-up: restore the local instance, run `pnpm dev` from `apps/server`
behind Portless, and show live startup progress. The original October goal remains
active and `open-matching.md` remains excluded.

## Local database evidence and repair

- Reproduced core startup failure against the configured local PostgreSQL instance:
  `checksum_mismatch`, then duplicate `job_schedule` and logo preference objects.
- Verified Git history: c8fb18d inserted exactly three blank lines into the companion
  for migration 0003. The local recorded checksum matched the preceding 5f64cef
  source exactly. Added a bounded allowlist for those LF/CRLF historical hashes,
  tied to the exact current digest. Unknown changes still fail closed.
- The local ledger contained only 0001–0008, while 0009 and 0011–0015 schema changes
  already existed. Created random disposable databases through the installed
  migration runner and compared affected columns, defaults, constraints, indexes,
  RLS, grants, triggers and the restore-epoch function/ACL. Under the migration
  advisory lock and table locks, recorded only the matching missing migrations.
- Preserved unrelated old instance-config differences (equivalent integer/bigint
  DNS TTL default casts and currency text casts). They are outside the newer
  migrations' scope and were not changed. No business rows or tables were deleted.
- Ran the actual migration runner afterward: all 15 migrations verified; the
  missing 0010 credential normalization executed transactionally. No secret values
  were printed or committed. Temporary reference databases were removed.

## Development launcher

- `apps/server`, root and legacy `apps/web` dev commands use one Portless entry.
- Preserve the established `https://web.stash.localhost` URL and signed-in cookies.
- Supervise core and Next dev as separate processes with one public port, private
  dynamic web port, shared storage, consistent origins, and separated owner secrets.
- Explicit server settings win; old web/database environment files supply fallbacks.
- Core source watch restarts the pair. Next hot reload remains native. Shared server
  package/environment edits require a manual restart; broad recursive package
  watching was too slow on this pnpm/Windows checkout and is not enabled.
- Windows termination covers descendants so Next workers cannot retain ports.
- Browser verified the real signed-in dashboard through HTTPS Portless.

## Validation

- Migration integration suite: 13/13 pass, including known-hash normalization,
  preserved settings, repeat runs and rejection of an unknown checksum.
- Development command tests: 2/2 pass (origins, ports, environment/storage, secrets).
- Supervisor regression checks and final scoped checks are recorded in the startup
  checkpoint after the complete follow-up slice settles.

## Resume broader work

The hosted-notification adapter still needs its deployment/configuration audit;
the web component fixes from prior agents still need final review/commits.
Preserve user CSS/font/design-system work,
lockfile and Turbo edits. Docker Desktop is currently stopped, so the final updated
image smoke must be rerun when the daemon is running. Earlier successful container
recovery evidence remains in 09-container-recovery.md. Do not mark the full plan
complete based on this local repair.
