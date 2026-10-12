# Account nicknames implementation plan

**Goal:** Let account owners choose a nickname that becomes the account name throughout Stash, with an empty nickname restoring the bank-provided name.

**Architecture:** Keep a nullable, bounded nickname on the owned bank account, separate from the imported name and payload. Existing provider projection updates explicitly list provider columns and leave the nickname alone. Resolve display names at every data-reading boundary so downstream tables, selectors, transfer titles, exports and matching views receive the same name. Reuse the authenticated, CSRF-protected wealth command path and its idempotent transaction ledger.

**Scope:** Bank accounts, including credit cards. Superannuation and Stripe accounts already have their own user-editable names and are not renamed by this feature. Preserve original bank names for the nickname editor and account search; displayed labels prefer the nickname. No account IDs, matching rules, balances or bank data change.

**UI:** A labelled nickname action beside each Accounts row opens the existing protected EntryDialog. One optional Nickname field, an explanation that it appears throughout Stash, and the bank name for reference. Save persists; clearing then saving restores the original name. Existing Cancel feedback and save-error behavior apply. Keep the existing layout, theme tokens and restrained interactions; energy 1, rhythm 1, motion 2.

## Stage 1: persistence

- [x] Add failing integration coverage for owner-scoped nickname save, clear, input bounds, foreign/deleted accounts, idempotent retry and provider-sync preservation.
- [x] Add a migration for `redbark_account.nickname`, preserving existing service-only grants and RLS. Update any existing SQL account-name projections that remain in use.
- [x] Extend `WealthCommand`, its strict schema, and transaction dispatcher with `account.nickname`.
- [x] Update database types, apply the migration, verify constraints and grants, run transactional fixtures that roll back, and commit this stage.

## Stage 2: display names and UI

- [x] Add failing reader and UI tests for nickname precedence, original-name fallback, search, edit, clear and save failures.
- [x] Centralize display-name fallback and apply it in wealth accounts, transactions/context/insights, income account references and receipts, snapshots, and budget matching queries.
- [x] Add the account-row nickname dialog with existing components; refresh wealth, budget, income, transaction and matching queries after a nickname change.
- [x] Run focused tests, full component/domain suites, type checking, scoped formatting and a production build. Check the dialog in the live app without changing the user's account nickname.
- [x] Review all account-name readers and the staged diff; commit only this feature, preserving pre-existing table/account styling edits.

## Validation record

### Persistence

- Migration `20261012055632_account_nicknames.sql` applied to the configured Supabase project. Existing service-only grants, RLS and invoker views preserved; security/performance advisors reported no new findings.
- `pnpm --filter @repo/database exec tsx --conditions=react-server tests/account-nicknames.integration.ts` passed. Disposable fixtures verified save, clear, ownership, unavailable accounts, idempotent retries, Unicode trim/length constraints, SQL labels and actual provider projection preserving nicknames. All fixtures rolled back.
- `pnpm --filter @repo/database exec tsc --project tsconfig.account-nicknames.json --noEmit --emitDeclarationOnly false` passed.
- Backend committed as `c497bf7` (`feat(packages/database): persist account nicknames`).

### Application

Commands below ran in `apps/web` unless noted otherwise.

- `pnpm exec vitest run lib/wealth lib/transactions lib/income`: 304 passed, 1 skipped; 49 files passed, 1 skipped.
- `pnpm exec vitest run --config vitest.components.config.mts`: 221 passed across 32 files.
- `pnpm exec tsc --noEmit`: passed.
- `pnpm exec next build`: passed, including TypeScript and 28 generated pages. Existing metadataBase warnings remain.
- Final targeted component check after the long-nickname wrapping fix: 17 passed across Accounts and budget connection tests.
- Scoped Biome checks and Git whitespace checks passed for the feature files. No dependencies added.
- Regression tests first failed on raw account names and missing nickname actions; passed after implementation. Coverage includes account search, transaction filters/rows/export, income receipts, clear, failed saves/retries, and cache refresh.

### UI and review

- Live desktop and 390px mobile checks confirmed the labelled Accounts action, bank-name reference, optional field, 80-character input limit, and reachable Save/Cancel actions.
- Attempting to close a dirty nickname dialog retained the form and focused Cancel. Cancel closed it. No real account nickname was saved during UI verification.
- Existing components, tokens and protected-dialog behavior retained; long names wrap in account rows. No new motion or decorative UI. Scoped antislop and visual checks passed.
- Separate spec and code-quality reviews passed. The code review prompted the long-name wrapping fix and found no remaining actionable issues.
- Screenshot: `C:/Users/bradley/.codex/visualizations/2026/10/12/01a12e36-e219-7133-9da2-f25939c37043/account-nickname.jpg`.
- Unrelated Accounts and Budget working-tree edits excluded. Frontend changes are committed locally on `master`; no push or frontend deployment was requested.
