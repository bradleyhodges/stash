# Automatic wealth history implementation plan

**Goal:** Capture daily wealth totals and a monthly portfolio breakdown without manual recording, and use the history in the optional monthly email.

**Architecture:** Extend the existing owner-scoped `wealth_snapshot` record with a generated net-worth value, capture provenance, and a versioned monthly breakdown. Keep the existing hourly, bounded wealth job; one reporting date has one snapshot. Reporting days remain Australia/Perth, consistent with bank history and digest boundaries.

**Tech stack:** PostgreSQL, existing transaction and scheduled-job layers, TypeScript/Zod, Next.js, existing email renderer.

- [x] Test and implement monthly detail projection with explicit financial fields, including resolved bank loan terms. Exclude budget items, provider payloads and account numbers.
- [x] Add a migration with a stored net-worth calculation, capture-kind constraints and a versioned JSON breakdown. Keep existing server-only permissions. Monthly records use the actual first-day date; never backfill an earlier day with current values.
- [x] Write daily totals and first-day detail in the same repeatable-read transaction. Completed snapshots are immutable. A first-day total without detail can be promoted atomically.
- [x] Preserve bounded job processing, independent user failures, cancellation, and retry visibility. Capture zero totals for previously tracked users after their last asset is archived. Stop pending if the reporting date changes before the next owner's capture.
- [x] Show daily totals and expandable monthly detail in History, remove the manual snapshot prompt, and keep email opt-in unchanged.
- [x] Add asset, liability and super totals to monthly emails while keeping missing/stale-boundary changes unavailable. Use decimal arithmetic for financial totals and deltas.
- [x] Validate focused unit/component tests, rollback database fixtures, generated schema types, browser layout and cron behavior; apply the migration and verify today's real totals.
- [x] Commit the coherent implementation on master, leaving unrelated files untouched.

## Validation — 14 October 2026

- Applied migration `20261013165751_automatic_monthly_wealth_history`; generated types match its live fields. The local filename matches the database migration ledger.
- From `apps/web`: `pnpm exec vitest run lib/wealth/snapshot-details.test.ts lib/wealth/snapshot-identifiers.test.ts lib/wealth/wire-identifiers.test.ts lib/wealth/repository.test.ts lib/notifications` — 86 tests passed.
- From `apps/web`: `pnpm exec vitest run --config vitest.components.config.mts lib/components/wealth-history.test.tsx lib/components/overview.test.tsx` — 5 tests passed. Used `NODE_PATH` pointing at the installed pnpm `@tailwindcss/postcss@4.3.3/node_modules` directory because the local package link is absent; dependencies were unchanged.
- From repository root: `pnpm --filter @repo/database exec tsx --experimental-test-module-mocks --conditions=react-server --test ../../apps/api/tests/wealth/*.test.mjs` — 17 tests passed.
- From `packages/database`: `pnpm exec tsx --conditions=react-server tests/wealth-history.integration.ts` — passed against PostgreSQL with all fixtures rolled back. Covers daily/monthly values, resolved bank loan terms, archival, immutable retries, promotion, dates, constraints and private table access.
- Live `captureDailySnapshots` returned `{ captured: 0, failed: 0, status: "complete" }`; today's existing record was retained. SQL verified stored net worth reconciles with asset, super and liability totals.
- `pnpm --filter @repo/email typecheck`, `pnpm --filter @repo/notifications typecheck`, and `pnpm typecheck` in `apps/api` passed.
- `pnpm typecheck` in `apps/web` remains blocked by five existing liability-performance fixture prop errors. `pnpm --filter @repo/database typecheck` remains blocked by the existing holiday/suburb compiler scripts referencing tables absent from generated schema types. No errors remain in this feature.
- Scoped Biome checks and `git diff --check` passed. Browser checks verified History totals, automatic-capture copy, the settings link and the monthly email preview. Monthly disclosure and missing/legacy records are covered by component tests; historical first-day details were not fabricated for the live account.
- The first detailed monthly record is due 1 November 2026 in Australia/Perth. Email delivery is currently disabled in application settings; user opt-in is unchanged. No email was sent.
