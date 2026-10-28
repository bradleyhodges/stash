# Local backup service progress

## Completed encryption helper

`apps/server/src/services/backups/archive-crypto.ts` streams a versioned AES-256-GCM envelope with a fresh 12-byte nonce, authenticated header, and 16-byte tag. Output is exclusive, private (0600), flushed, and removed on failure. Decrypted staging must not be used until full authentication succeeds. Cleanup failures remain observable even when cancellation also occurs.

Spec and security/quality review approved after fixing cancellation masking a failed plaintext cleanup. Nine tests cover binary/empty archives, nonce uniqueness, key/header/ciphertext/tag tampering, truncation, no-overwrite, pre-cancel/in-flight cancellation, missing input, and injected cleanup failure. Parent and reviewer ran the focused suite; parent typecheck and scoped Biome passed.

This was the first completed layer. The following sections record subsequent archive, database and controller work; final service integration is still in progress.

Do not mark stage 03 complete based on the crypto helper alone. Recovery key must be separately downloadable and excluded from archive payloads. Restore must validate an archive completely before any database or application-data mutation.

## Completed archive and database primitives

`archive.ts` streams gzip level 9 with tar-stream, validates a versioned manifest, rejects unsafe/nonportable paths, links/devices/duplicates, bounds entries, source traversal and expanded content, and extracts only into exclusively created private staging. Inputs are opened as regular files and checked for changes. Cancellation checks cover empty directory traversal as well as file streams. Failed output is removed; existing destinations are preserved.

`process.ts` manages a single PostgreSQL subprocess without a shell, streams stdout, drains stderr without exposing it, bounds execution time, escalates cancellation, flushes output and removes partial dumps. `database.ts` uses a temporary private password file and verified TLS policy, never exposes a password in arguments or child environment, and removes temporary credentials. `pg_dump` produces a consistent custom-format dump with internal compression off; outer archive compression handles it. `pg_restore --file=-` parses the complete dump before any future database restore.

Independent spec/security-quality review approved these helpers after fixing uncancelled traversal of empty directories. Deterministic regression opened 33 directories before the fix and exactly 3 afterward. Parent archive checks: 11 passed/1 Windows symlink skip; earlier Linux run passed all 11 then-current checks. Process/database unit checks: 7 passed. Native PostgreSQL 18 integration creates two disposable databases, migrates the first, dumps/validates/restores the full schema and binary data into the second, compares migration checksums, rejects a truncated dump, and removes both databases. That integration passed. No application database or live Supabase data was changed.

Tar-stream is justified as a maintained streaming archive parser/generator instead of a custom format/parser. Proper-lockfile is shared with the Pro service for cross-process state serialization; package/lockfile ownership is with the jobs foundation integration commit.

Archive/database helper commit: `4d9af4e`. Maintenance coordination, job/admin adapters, upload/restore orchestration, settings UI and remote transport are separate integration work.

## Completed local controller (after helper commit 4d9af4e)

`service.ts`, `contracts.ts`, `private-files.ts` and `service.test.ts` now implement settings with optimistic revision/environment overrides, private durable recovery keys, serialized backup publication, last-five rotation ordered by a persistent sequence rather than wall-clock time, safe downloads and validated restore staging. Failed remote upload preserves the local archive and returns a partial outcome. Shutdown cancels work and closes downloads/staging.

Review found cancellation at the end of validation could orphan restore staging, and shutdown could miss a download still opening its file. Both deterministic regressions failed before repair and now pass. Thirteen controller tests pass on Windows; twelve also passed in a bundled Linux container before the subsequent instance-key/crash-cleanup additions. Independent re-review approved with no remaining P1/P2 findings. Parent and reviewer ran 13 controller checks and 11 archive checks (one Windows symlink skip); typecheck and scoped Biome passed.

Full backups now include `instance.json` containing the original STASH_ENCRYPTION_KEY inside the archive, because encrypted database credentials cannot be recovered with a newly generated deployment key. The separate backup recovery key remains outside the archive. This avoids requiring users to have separately saved an old deployment secret. Restore integration must read/validate this material, preserve authoritative environment configuration, and either safely re-encrypt credential columns or require the archived application key before committing a restored database. No database restore mutation is currently exposed.

The snapshot callback now receives a capture-specific AbortSignal and `{runId}`. The backup job will pass its durable run ID so maintenance can drain other jobs without waiting for itself. Core_foundation is implementing the maintenance gate, scheduler/lifecycle pause and supervised Next pause/restart over private IPC. Parent must wire this callback; never use the tests' direct-call snapshot stub in production.

The next exclusive writer removes abandoned creation staging after a crashed writer. Validated restore staging still needs a bounded lifecycle when exposed by HTTP. Remaining: integrate maintenance and job/admin adapters, archive upload and transactional restore orchestration, generated key downloads/settings panels, remote transport, and final full native round-trip through the integrated service. Stage 03 remains unfinished until those adapters and workflows are connected.

Administrator adapters are being implemented separately in `services/routes.ts`, backup job definition and shared database administration authorization. Focused route checks and isolated SQL audit/rate-limit checks passed; these adapters are not included in the controller review/commit.
