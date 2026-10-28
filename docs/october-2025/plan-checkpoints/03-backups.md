# Local backup service progress

## Completed encryption helper

`apps/server/src/services/backups/archive-crypto.ts` streams a versioned AES-256-GCM envelope with a fresh 12-byte nonce, authenticated header, and 16-byte tag. Output is exclusive, private (0600), flushed, and removed on failure. Decrypted staging must not be used until full authentication succeeds. Cleanup failures remain observable even when cancellation also occurs.

Spec and security/quality review approved after fixing cancellation masking a failed plaintext cleanup. Nine tests cover binary/empty archives, nonce uniqueness, key/header/ciphertext/tag tampering, truncation, no-overwrite, pre-cancel/in-flight cancellation, missing input, and injected cleanup failure. Parent and reviewer ran the focused suite; parent typecheck and scoped Biome passed.

The complete service is not yet implemented. Remaining: streaming tar/compression and safe extraction, consistent PostgreSQL dump, persisted configuration/recovery key, atomic publication/last-five rotation, scheduler adapter, authorized list/create/download, restore workflow and documentation, remote integration.

Do not mark stage 03 complete based on the crypto helper alone. Recovery key must be separately downloadable and excluded from archive payloads. Restore must validate an archive completely before any database or application-data mutation.

## Completed archive and database primitives

`archive.ts` streams gzip level 9 with tar-stream, validates a versioned manifest, rejects unsafe/nonportable paths, links/devices/duplicates, bounds entries, source traversal and expanded content, and extracts only into exclusively created private staging. Inputs are opened as regular files and checked for changes. Cancellation checks cover empty directory traversal as well as file streams. Failed output is removed; existing destinations are preserved.

`process.ts` manages a single PostgreSQL subprocess without a shell, streams stdout, drains stderr without exposing it, bounds execution time, escalates cancellation, flushes output and removes partial dumps. `database.ts` uses a temporary private password file and verified TLS policy, never exposes a password in arguments or child environment, and removes temporary credentials. `pg_dump` produces a consistent custom-format dump with internal compression off; outer archive compression handles it. `pg_restore --file=-` parses the complete dump before any future database restore.

Independent spec/security-quality review approved these helpers after fixing uncancelled traversal of empty directories. Deterministic regression opened 33 directories before the fix and exactly 3 afterward. Parent archive checks: 11 passed/1 Windows symlink skip; earlier Linux run passed all 11 then-current checks. Process/database unit checks: 7 passed. Native PostgreSQL 18 integration creates two disposable databases, migrates the first, dumps/validates/restores the full schema and binary data into the second, compares migration checksums, rejects a truncated dump, and removes both databases. That integration passed. No application database or live Supabase data was changed.

Tar-stream is justified as a maintained streaming archive parser/generator instead of a custom format/parser. Proper-lockfile is shared with the Pro service for cross-process state serialization; package/lockfile ownership is with the jobs foundation integration commit.

Current parent work: `private-files.ts` and `service.test.ts` are incomplete service work; the service test intentionally starts red until `service.ts` exists. Do not include these in the completed helper commit. Remaining: local controller/settings/recovery key/rotation, maintenance snapshot coordination, job and admin routes, upload/restore orchestration and UI, remote transport.
