# Database production hardening implementation plan

> For agentic workers: use the dispatching-parallel-agents workflow for independent integrity, access-control and query audits. The parent reviews and rehearses the combined migrations before applying them. Work on master and preserve unrelated edits.

**Goal:** Enforce safe financial relationships in PostgreSQL, cover actual relationship/query access paths, and restrict database exposure without changing the application contract.

**Architecture:** Retain raw ULID identities and existing soft-delete behavior. Replace scalar financial links with owner-aware composite foreign keys, add only justified indexes, and keep server-only tables closed to client roles. Preserve shared employers, archived financial history, Auth.js table definitions and provider replay behavior.

**Stack:** Supabase PostgreSQL 17.11, SQL migrations, PostgreSQL 18 local rehearsal, existing TypeScript repositories and database integration suites.

## Stages

- [x] Inspect live catalog, advisors, query plans, current repository writes, pool settings and managed backup/security settings. Store a fresh private backup and restore it into a dedicated local database.
- [x] Rehearse `20261012101300_database_integrity_hardening.sql`: owner keys, fourteen replacement relationships, three vehicle-budget relationships and validation of existing employment checks. Execute `tests/database_integrity_hardening.sql` to prove cross-owner rejection, safe optional unlinking, preserved history and shared employers.
- [x] Rehearse `20261012101308_database_access_hardening.sql`: remove unnecessary client grants, fix function search paths and restrict future application-owned objects. Execute `tests/database_access_hardening.sql`, including service-role ULID generation and unchanged RLS event-trigger behavior.
- [x] Rehearse `20261012101319_database_performance_indexes.sql`: full relationship indexes, covered merchant eligibility lookup and guarded exact-duplicate removal. Execute `tests/database_performance_indexes.sql`; compare the merchant claim query plan before and after.
- [x] Rehearse `20261012101328_transaction_annotation_integrity.sql`: validate note ownership and complete transaction scope. Prove that hard deletion removes only the affected notes and soft deletion preserves history.
- [x] Run affected repository integration suites against the rehearsal, verify Auth.js rows/schema are unchanged, and commit each coherent stage.
- [x] Apply the rehearsed migrations with bounded lock/statement timeouts. Refresh generated relationship types, check application types, live catalog invariants, repository reads and provider health. Record validation limitations below.
- [x] Re-run advisors and document genuine remaining operational limits. Restore the local scheduler paused for maintenance.

## Rehearsal commands

The dedicated local database is `stash_production_audit` on `127.0.0.1:16432`. The test fixture guards prohibit running destructive integrity fixtures elsewhere. Run migrations inside one transaction each:

```powershell
& 'C:/Program Files/PostgreSQL/18/bin/psql.exe' -h 127.0.0.1 -p 16432 -U postgres -d stash_production_audit -v ON_ERROR_STOP=1 --single-transaction -f <migration-file>
& 'C:/Program Files/PostgreSQL/18/bin/psql.exe' -h 127.0.0.1 -p 16432 -U postgres -d stash_production_audit -v ON_ERROR_STOP=1 -f <regression-file>
```

For live changes use the Supabase migration tool with the exact rehearsed SQL. Do not retry an ambiguous outcome without first checking migration history and catalog state. A lock timeout must roll back the stage rather than leave partial constraints.

## Decisions

- Full relationship indexes include archived rows because foreign keys remain relevant after soft deletion. Existing unique and useful partial indexes are retained; an index is not removed just because current statistics show no scans.
- Employers may be shared (`user IS NULL`), so their existing reference validation remains compatible with shared records.
- Existing scalar delete actions are retained. Composite `SET NULL` actions clear the optional linked ID only, never the owning user.
- Auth.js tables receive no alterations. Their timestamp helper receives only a fixed function search path; its body and trigger definitions remain unchanged.
- The small live dataset permits short transactional index builds with a lock timeout. This is not a template for blocking index creation on large production tables; larger deployments should stage concurrent indexes before constraints.
- No speculative memory/connection tuning, network allowlist change or paid recovery upgrade. Those depend on workload, deployment egress and recovery objectives.

## Initial evidence

The live database is 66 MB. Advisors reported fifteen uncovered foreign keys and mutable search paths in three functions. All 64 public tables already have RLS, and all 23 public views use invoker security. Most tables intentionally have no client policy because application access is through trusted server repositories.

A bounded read-only merchant claim query took 18.657 ms and 3,621 shared buffer hits, scanning the 5,397-row transaction table twice. Statement history includes integration tests and earlier code, so those historical averages are not a clean application benchmark.

Five managed physical backups were reported completed, with the latest at 2026-10-11 21:06:23 UTC. Point-in-time recovery is disabled. Database SSL enforcement is disabled, although application connections verify TLS; changing enforcement requires a brief managed restart. Network access currently permits all IPs; a narrower allowlist requires verified application egress addresses.

## Applied changes

All four migrations were applied to `povjzlybledcbjhiqwup` on 12 October 2026. Their filenames match the versions returned by managed migration history. No application records were rewritten by the migrations.

- Fourteen existing relationships now include their owner; five missing relationships cover vehicle budgets and transaction notes. Required owners are non-null. Six unique indexes provide the referenced keys.
- Twenty-five additional indexes cover foreign-key lookups and the measured merchant eligibility query. Four exactly redundant nonunique indexes were removed after checking their definitions. Other indexes remain because the available statistics are too recent to justify removal.
- All three previously unvalidated employment checks are validated. Live catalog checks report no unvalidated public checks/foreign keys and no invalid or unready indexes.
- Client grants were removed from four server-only tables, three utility functions received fixed search paths, and the privileged RLS event-trigger function no longer grants client execution. New postgres-owned objects retain service-role access without implicit client grants. Managed `supabase_admin` defaults are unchanged.
- Generated TypeScript relationship metadata was refreshed and checked against all 64 live public tables. Existing row shapes (including stricter generated-column write types), other schemas and Auth.js definitions were preserved.

## Verification results

The four new SQL suites failed before their corresponding migrations and passed afterward on a fresh restored database. Fixture suites roll back and refuse to run outside `stash_production_audit`. The access and index suites are read-only and also passed live.

All 64 restored table contents matched their pre-migration hashes after the migrations and rolled-back fixtures. Auth.js columns, constraints, indexes, triggers, ACLs and RLS settings matched before and after on both the restored and live databases; live Auth.js rows also matched. Four live budget/request tables changed during concurrent application use, so a whole-database live content equality claim is not made.

Run the affected integration suites from `packages/database` with `pnpm exec tsx --conditions=react-server tests/<name>.integration.ts`:

| Environment | Passing suites |
| --- | --- |
| Restored database with a trusted local TLS certificate | `budget-allocations`, `liability-account-linking`, `asset-details`, `account-nicknames`, `transactions`, `transaction-rule-conditions`, `budget-editor-bulk`, `budget-editor-matching`, `queues`, `stripe` |
| Live database; read parity and rolled-back fixtures | `notifications`, `income`, `budget-plan`, `budget-allocations`, `transactions`, `asset-details` |

The initial local notification parity attempt compared local SQL data with a live Supabase reader and failed on the different cached observation timestamp. It subsequently passed with both sides targeting the live database. No assertion was weakened.

The restored scheduler subsequently returned HTTP 200 for Redbark drain, Stripe and notification jobs. Merchant enrichment returned 503: the 10:22 UTC job recorded `provider_insufficient_quota` after successful claim/defer writes. The worker deliberately reports failed provider calls as 503, and the prior scheduler log contains the same failure before these migrations. No additional provider calls were made to diagnose it. A paused scheduler was not left behind after migration maintenance.

`pnpm typecheck` passed in `apps/api`. The web check encountered concurrent budget-icon test changes (`budget-category-icon.test.tsx`, `budget-category-icons.test.ts`) with incompatible icon prop types. The database package check remains blocked by existing `compile-holidays.ts` and `compile-suburbs.ts` references to tables absent from the live schema. These unrelated files were not changed. A full production build was not rerun for these SQL and generated-relationship changes. `pnpm exec biome check packages/database/types/supabase.ts` passed.

The merchant lookup now uses the new index for both transaction probes. The warm live sample was 13.392 ms with 2,373 buffer hits and no reads, compared with 18.657 ms and 3,621 hits before. The first cold sample took 67.866 ms with 53 reads. These are individual plan observations, not a throughput or latency guarantee. There were no temporary spills in these query plans.

Autovacuum and autoanalysis are active and recent. Transaction statistics were current, with dead rows below the ordinary vacuum threshold and no old snapshots or deadlocks. Observed temporary-file history included administrative introspection and audit work; it did not justify increasing application memory settings. Existing pool limits and transaction timeouts were retained.

After the changes, advisors reported zero warnings/errors and zero uncovered foreign keys. Remaining notices are [RLS without client policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), which is intentional for trusted server access; [indexes without recorded scans](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index), including the newly added relationship indexes; and a [Supabase Auth connection-allocation notice](https://supabase.com/docs/guides/deployment/going-into-prod). Stash uses Auth.js; its tables and managed Auth configuration were not altered.

## Operational limits

- Database TLS is verified by the application. [Managed SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement) remains disabled because enabling it requires a database restart during active application use. Enable it in a maintenance window and verify both strict-TLS connectivity and rejection of unencrypted connections afterward.
- Network restrictions still allow all IPs. Restrict them only after obtaining the fixed outbound addresses for every deployed server, worker and operator path.
- Five completed managed physical backups were confirmed, and a fresh private public-schema backup was restored successfully for this rehearsal. [Point-in-time recovery](https://supabase.com/docs/guides/platform/backups) remains disabled. The rehearsal does not verify the managed restore process or Storage-object recovery; database backups do not contain Storage objects.
- Polymorphic income targets, asset valuations and budget source keys cannot use ordinary scalar foreign keys in their current representation. Existing write validation and soft-delete behavior remain. Direct administrative hard deletion or owner reassignment can still orphan these references; changing that contract requires a separate deletion-policy design covering archival history, unlinking and account removal.
- Provider scope failures and deferred merchant enrichment are independent of database integrity. No claim is made that this work backfilled missing provider scopes or completed the enrichment queue.
