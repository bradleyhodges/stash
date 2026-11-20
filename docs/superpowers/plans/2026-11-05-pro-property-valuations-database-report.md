# Property valuation database implementation report

## Status and commit

Completed the database/shared-contract task on `codex/pro-property-valuations`.
Implementation commit: `3567ddf` — `feat(packages/database): persist protected property valuation automation`.
No live database migration, provider call, deployment or notification was performed.
Existing unrelated web/design-system/dependency edits and the main agent's server changes were preserved.

## Implementation

- Added shared strict search/value wire schemas and inferred types. Quotes require complete dates, UTC timestamps, positive safe integer AUD figures and ordered ranges. Opaque provider references preserve case, support the hosted punctuation pattern and allow up to 256 characters. Search fields fit the existing property form limits.
- Added optional explicit country and automation input fields. Country must be two uppercase letters or null. Read-only synchronization metadata is excluded from asset inputs. Read schemas/read DTOs expose compatible defaults for older fixtures and readers.
- Extended `writeWealth` and `writeWealthInTransaction` with trusted `allowPropertyAutomation`, defaulting to false. New enablement and changes to an enabled reference require that permission. Existing unchanged automation and opting out remain editable. Explicit AU country and a valid linked provider ID are required.
- Exported `PropertyAutomationAuthorizationError` from `@repo/database/wealth/property-automation`, extending `DomainError`, with status 403 and `code = "property_pro_required"`. Core can refresh entitlement only after this error and retry the identical request ID. The rejected transaction leaves no request-ledger entry.
- Partial updates preserve omitted details. Manual address edits clear an old reference; country, currency, linked ID and opt-in changes invalidate leases/revisions. Manual valuation and archive commands also invalidate outstanding work.
- Added additive `0017-pro-property-valuations.sql`, registered in the existing ordered/checksummed bootstrap path. Existing properties retain unknown country and automation off. Legacy `is_manage_value` remains inert. Existing valuation dates seed manual provenance.
- Added durable due/check/error/lease/revision/estimate fields plus an immutable applied-observation table containing the full quote, currency, converted value, exact USD-base FX legs/date and linked valuation-history ID. Updated the Drizzle representation and compatibility database types.
- Implemented the exact claim/complete/fail interfaces from the task brief. Claims use deterministic ordering, bounded batches/leases, `FOR UPDATE SKIP LOCKED` and expired-lease recovery. Transactions release before external I/O. Completion/failure use owner-then-property locking and recheck ownership, reference, currency, opt-in, AU country, revision, token and lease expiry.
- Successful checks use the midpoint and schedule one UTC calendar month after the check, clamped at month end. Duplicate applied source dates and older source/manual observations do not append history or replace financial values. History, audit evidence, financial value and claim release commit atomically.
- AUD needs no FX. Other currencies use matching-date trusted USD-base rates with SQL numeric arithmetic (`target / AUD`, including synthetic USD target rate 1). FX dates must be at most seven days before, and never after, the provider date. Missing/stale FX records `fx_unavailable`, preserves money, retains the quote and retries in six hours. General failure retry delay is clamped to one minute through seven days and accepts only sanitized error codes.

## Verification

Tests were written before the initial implementation and observed failing for unsupported input fields and the direct-writer paid-automation bypass. Additional red/green regressions covered the read-model defaults and hosted reference length/case contract.

Passed:

- `pnpm --filter @repo/database exec tsx --conditions=react-server --env-file=.env --test tests/property-valuations.test.ts tests/property-valuations.integration.ts` — 6 tests. The integration test creates and drops a random disposable database. It covers migration upgrade/default preservation/idempotency; authorization and same-request retry; ownership; lease duplicates/expiry/reclaim; manual, opt-out, relink and archive races; source regression; concurrent duplicate completion; actual SKIP LOCKED behavior while another connection holds a row lock; forced audit failure rollback followed by successful retry; missing/stale/future FX; AUD-to-NZD and AUD-to-USD math; exact FX evidence; readPortfolio synchronization DTOs; cancellation before claiming. It also runs the existing asset-details regression script inside the disposable database.
- Calendar test cases cover non-leap February, leap February, 31-to-30-day month transitions and year rollover while preserving check time.
- `pnpm --filter @repo/database exec tsx --conditions=react-server --env-file=.env --test tests/migrations.integration.mjs` — 14 tests passed, including fresh bootstrap, upgrade prefixes, checksum safety and runtime grants.
- `pnpm --filter @repo/shared test` — 3 contract/compatibility tests passed.
- `pnpm --filter @repo/database typecheck` — passed.
- `pnpm --filter @repo/database exec tsc --project ../shared/tsconfig.json --noEmit --emitDeclarationOnly false` — passed.
- Scoped `pnpm lint:biome --check` across all 16 touched TypeScript/JavaScript files — zero findings after formatting.
- `git diff --cached --check` — passed before commit.

The ordinary `pnpm --filter @repo/shared typecheck` script initially resolved an unavailable/incorrect `tsc` shim in that package. The explicit compiler invocation from the database workspace above successfully checked the shared project without changing dependencies.

## Review and limits

Self-review checked lock ordering, stale-work guards, partial update semantics, idempotency, migration defaults, trusted permission propagation, FX arithmetic and atomic audit/history behavior. No implementation concerns remain within this task's scope.

Live-provider/browser behavior, server entitlement enforcement and UI behavior belong to the other task owners and were not claimed as validated here. Migration deployment remains explicitly outside the authorized scope. Successful provider observations are financially idempotent per property, linked address and source date; repeated checks of that observation update check scheduling without adding another valuation.
