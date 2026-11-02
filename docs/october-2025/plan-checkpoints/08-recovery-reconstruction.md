# Trusted recovery data reconstruction

## Boundary and API

`reconstructRecoveryDataInTransaction({ source, target, signal, transformRow? })`
copies Stash table data into a schema created from installed, trusted migrations.
It returns `{ tables, rows, bytes }`. The caller owns the destination `pg.Client`,
its explicit transaction, the first-administrator lock, maintenance, final commit
marker, filesystem journal, and any final promotion. This helper never commits,
creates databases, transfers ownership, opens a live connection, or executes
archived SQL as the destination owner.

The source is a `RecoveryDatabaseReader` from the restricted candidate callback.
It remains in a stable read-only transaction throughout extraction. The helper
combines `source.signal` with the caller's signal; the target lifecycle must also
close/abort its connection when that combined lifetime ends. A caller-supplied
`transformRow(table, row, signal)` receives fixed-column string/null data and can
re-encrypt known credentials using explicit keys. It must settle cooperatively
and must not mutate process environment or open unrelated connections.

The helper requires a destination transaction through a savepoint. Any error rolls
back that savepoint before returning a static failure. Successful return leaves
the enclosing transaction open so the caller can atomically add `recovery_commit`.
Both `schema_migration` and `recovery_commit` are excluded from copying. The trusted
target ledger must exactly match the source's verified migration prefix, with a
minimum prefix of 0010. Same database names are rejected conservatively. Any target
user causes refusal; other nonempty tables are refused except an explicit list of
configuration/category/job seed tables that can exist before first setup.

## Data and validation

- The table and column allowlist comes only from the trusted target. Source ordinary
  tables, ordered columns, built-in scalar types, domain bases and enum labels must
  match. Foreign/partitioned/inherited tables, mismatched shapes, identity columns,
  unknown custom base types and excessive catalogs fail closed. Source views cannot
  substitute for tables. Source functions, triggers, defaults, policies and indexes
  are never transferred.
- Generated columns are omitted and recomputed by the trusted target. Values travel
  through PostgreSQL text parameters rather than JavaScript number/date conversion;
  exact decimals, JSON, bytea and microsecond timestamps survive. Fixed PostgreSQL
  formatting/search-path settings are used. `row_security=off` fails instead of
  silently accepting a filtered source snapshot.
- A SQL CASE rejects serialized rows above 16 MiB before the driver receives their
  value. The source cursor fetches one row at a time. Target batches are capped at
  100 rows, 60,000 parameters and an 8 MiB threshold (one bounded row can cross that
  threshold). Total source data is capped at 128 GiB and ten million rows. Both
  source and target operations retain finite query/cancellation boundaries.
- Only destination USER triggers are disabled during loading. Their original modes
  are restored transactionally. CHECK/UNIQUE constraints continue to enforce values.
  Foreign keys are recreated from trusted target definitions as NOT VALID, then
  explicitly validated; merely enabling an old FK trigger would not validate rows.
- Additional owner checks cover legacy single-column owner FKs, polymorphic asset
  valuations, income targets/provider scopes/receipts, and budget funding/source keys.
  Archived records may still be referenced, preserving valid historical data without
  allowing links to another user's records. No current-availability mutation trigger
  is blindly replayed over historical records.
- The annotation/rule category triggers deliberately do not run during historical
  import. Their trusted function requires a currently available provider category,
  excluding archived/deleted categories. A valid saved annotation can outlive that
  availability; replaying the trigger would reject an otherwise valid backup. A
  native regression saves an annotation while its category is available, archives
  that category normally, and confirms reconstruction retains the annotation and
  restores the original trigger for future writes. Ordinary category length checks
  and all owner/FK checks still apply.

This is a data-copy boundary, not an operating-system resource sandbox. PostgreSQL
must still compute source expressions to determine their size; extraction timeouts
and staging restrictions remain necessary. The parent must validate/rekey credential
envelopes, apply later trusted migrations, ensure a usable administrator exists, and
complete its first-run recovery transaction and filesystem protocol before activation.

## Verification (2026-10-30)

- TDD red: native integration suite initially failed on the absent helper module.
- `pnpm exec tsx --conditions=react-server --env-file=../../packages/database/.env --test tests/recovery/reconstruct.integration.ts`
  from `apps/server`: twelve tests passed (eleven cases plus wrapper). Only uniquely
  named disposable databases and private temporary directories were used.
- Covers precision, microseconds, recomputed generated numeric values, exact bytea,
  existing/same-database refusal, view substitution, real FK validation, cross-owner
  rejection, valid archived valuation history, cancellation rollback, oversized rows,
  actual restricted-reader staging/copy, absent archived functions on the target,
  required outer transaction, source-lifetime cancellation, and safe transformation
  failures. Target constraints/triggers/data are restored after failure.
- The 10,000-transaction native regression includes realistic synthetic JSON payloads,
  generated amounts, total verification, and the archived category scenario. The
  final measured copy transferred 10,040 total rows / 11,130,941 serialized bytes in
  2,146 ms (4,659 transactions/second, 10,114 source FETCH calls), including schema,
  FK and ownership validation. Setup/migrations and cleanup are outside that timed
  interval. An earlier run measured 2,097 ms. This supports retaining FETCH 1 and its
  strict per-result memory bound: linear local extrapolation is about 21 seconds for
  100,000 transactions, not an independent 100,000-row measurement. Remote database
  latency adds one round trip per row, so this is not a throughput guarantee across
  networks; the overall callback deadline remains the final bound.
- Scoped Biome passed. Final server typecheck is recorded with the commit handoff.

Parent independent review approved the helper, including an independent eleven-test
native run before the expanded benchmark/category case. Parent orchestration remains
separate. No production database or real account data was modified.
