# Precious Metal Assets Implementation Plan

> Execute in coherent stages on master, as requested. User has authorised implementation without an approval pause.

**Goal:** Track any number of gold, silver and platinum holdings in grams using one daily instance-wide GoldAPI cache.

**Architecture:** The API app holds the optional provider key. A durable daily request ledger and monthly cap protect its quota. Shared price observations retain provider metadata; asset valuations retain quote and quantity provenance. Existing other assets remain manual.

**Tech stack:** Next.js, TypeScript, PostgreSQL, existing cron handler and asset editor.

- [x] Database: migration, instance currency (initial AUD), comprehensive shared quotes, durable request claims, per-asset daily values, validation and rollback integration tests.
- [x] API: bounded provider adapter, nullable platinum data, protected daily cron, server-only environment key, provider/route tests.
- [x] Web: Gold/Silver/Platinum/Other selector, grams, cached estimate and date, manual fallback, cards and editor tests.
- [x] Verify schema permissions, request replay, independent failures, ownership, historical quantities and rounding. Apply migration, initialise cache at most once per metal, inspect UI, commit coherent changes.

Daily dates use the app's existing Australia/Perth reporting day. Provider timestamps remain explicit and are not replaced by the fetch date. Three requests daily consume at most 93 in a 31-day month; all attempted requests, including failures, count toward the local 100-request cap. No provider calls occur on asset reads or writes. Failed daily requests wait for the next scheduled day.

## Verification

- 34 provider, authenticated cron and job tests passed.
- 58 asset schema, DTO, record and cached-price route tests passed.
- 33 component tests passed with an isolated CSS-free test configuration; the normal component runner cannot resolve the existing PostCSS plugin.
- Real PostgreSQL integration passed with all fixtures rolled back, including request replay, monthly quota, lock exclusion, stale observations and historical quantities.
- API and focused database typechecks passed. Full web typecheck retains five pre-existing liability-performance test fixture errors.
- Both migrations applied. First authenticated live sync saved three AUD quotes; second returned three skips. Exactly three provider reservations remained.
- Browser preview verified 1 g gold at the cached value. No user asset was created during UI testing.
- Local scheduler reloaded the daily 00:05 UTC / 08:05 Perth metals job.
