# Live category catalogue and linked budget icons

Use `redbark_category` as the owner-scoped source for selectable categories, category grouping and configured Tabler icons. Existing budget assignments and source groups remain visible; stale empty entries from the old static list do not become selectable categories.

## Tasks

- [x] Add one paginated Redbark catalogue reader, resolving leaf categories and parent group metadata within each connection. Deduplicate names deterministically, exclude unavailable records and expose configured Tabler import names.
- [x] Replace the copied transaction catalogue in transaction reads and write validation. Add a compatibility migration for obsolete foreign keys without deleting historical reviews or rules. Verify migration and writer ownership in a disposable database.
- [x] Include the catalogue in budget plans; remove `BUDGET_CATEGORIES` and custom category creation from selectors, draft initialization, grouping and bulk destinations. Keep existing assigned labels visible and sortable.
- [x] Add source icons for linked loan, employment and rental groups, with configured database icons taking precedence. Keep the icon catalogue on the server.
- [x] Run spec and quality review, focused tests, type checking, build and browser verification. Commit coherent changes on master, preserving unrelated work.

Database implementation is delegated under subagent-driven-development. Frontend integration and final verification remain with the primary agent. Do not change remote schema until the migration is concrete, tested and reviewed.

## Verification

- Specification and quality reviews passed after correcting deletion of the last legacy-category item, large catalogue ordering, exact provider labels, and editing saved reviews/rules whose category was retired.
- `pnpm --filter @repo/database test:transaction-category-reader`: 4 passed.
- `pnpm --filter @repo/database test:transaction-categories`, with `CATEGORIES_TEST_DATABASE_URL` pointing to disposable loopback PostgreSQL: passed migration, ownership, direct writes, compatibility and budget save checks.
- From `apps/web`, `pnpm exec vitest run --config vitest.components.config.mts`: 250 passed. The final transaction-review and budget-editor regression run passed all 18 tests, including two additional retired-category cases.
- From `apps/web`, `pnpm exec vitest run`: 434 passed, 1 skipped, 1 unrelated existing failure. The account-label assertion in `budget-read.test.ts` expects the bank and last four digits; pre-existing working-tree edits intentionally omit them. Those edits remain outside this feature.
- Web TypeScript check and `pnpm exec next build`: passed. Scoped Biome check passed.
- Browser: verified linked loan/rental/salary icons and all 24 live leaf categories in edit mode. No financial records were saved during verification.
- Migration `20261012072155_live_transaction_categories` applied to Stash. Verified service-only invoker helpers, fixed search paths, both validation triggers, removal of obsolete category foreign keys, the larger order limit, and unchanged counts of existing reviews, rules and category rows.
