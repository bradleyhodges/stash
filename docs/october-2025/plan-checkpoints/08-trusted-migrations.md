# Trusted schema reconstruction

`packages/database/scripts/migrations.mjs` now exposes `migrationManifest()`, an
ordered list of canonical checksums computed from the installed SQL and companion
files. Recovery can call `migrateDatabase(client, { through: name })` to reconstruct
the exact trusted schema version represented by a backup before importing its data.
Unknown targets fail before any database mutation; a database already beyond the
requested target cannot be downgraded. Ordinary startup continues to apply every
installed migration transactionally under the existing advisory lock.

No applied SQL or companion source was changed. The historical canonical checksum
format and the migration runner's Windows CRLF compatibility remain intact. The
manifest exposes canonical checksums only: archives retaining pre-normalization
Windows checksums will currently be rejected conservatively by recovery staging.

Validation on 2026-10-30: the new regression first failed on the absent export. All
12 native migration tests then passed, including prefix reconstruction, upgrade with
data retained, unknown-target refusal, no downgrade, legacy credential handling and
repeated initialization. An independent reviewer inspected the diff and reran all
12 successfully. Scoped formatting passed.

This is a recovery building block, not a complete restore workflow. Untrusted dump
objects must never be granted ownership or executed by the migration owner. The
next stage copies data into this independently constructed schema, validates
constraints and ownership, rekeys credentials, then performs journaled promotion.
