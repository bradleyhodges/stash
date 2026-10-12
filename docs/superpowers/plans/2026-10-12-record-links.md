# Linked record URLs implementation plan

> **For agentic workers:** Use subagent-driven-development for the API contract and separate spec/quality reviews. Work on the user-requested `master` branch; preserve unrelated edits.

**Goal:** Financial records and references expose the actual record ID plus a relative application URL which opens that record's view or edit modal.

**Architecture:** A shared, pure record-link module maps known record kinds to encoded, domain-free paths. Existing fields remain compatible; primary entities gain `href` and relationships gain typed `links` containing `{ type, id, href }`. Authenticated dynamic pages resolve a single owned record by ID, independent of list pagination, and reuse the existing protected forms. Direct visits and client navigation use the same destination. Missing, archived and foreign records produce the same unavailable result.

**Tech stack:** Existing Next.js App Router, React, Base UI dialogs, TypeScript, Zod, Supabase readers and Vitest. No new dependencies or database migrations.

## Scope and URL contract

| Type | Path | Destination |
| --- | --- | --- |
| account | `/accounts/:id` | Account nickname editor with bank identity |
| property | `/property/:id` | Property editor |
| vehicle | `/vehicles/:id` | Vehicle editor |
| asset | `/assets/:id` | Other asset editor |
| liability | `/liabilities/:id` | Liability editor |
| employment | `/income/employment/:id` | Employment editor |
| rental | `/income/rental/:id` | Rental income editor |
| holding | `/investments/:id` | Holding details and price editor |
| budget | `/budget/:id` | Budget item editor |
| allocation | `/budget/allocations/:id` | Savings allocation editor |
| goal | `/goals/:id` | Savings goal editor |
| super | `/super/:id` | Superannuation account editor |
| employer | `/income/employers/:id` | Employer details |
| stripe | `/income/stripe/:id` | Connected Stripe account details |

IDs are actual application record IDs, not synthetic budget entry IDs, source keys, or provider connection IDs. Existing raw IDs and labels remain. Null relationships return no fabricated destination. A link conveys navigation, never authorization; every destination checks the signed-in owner. External data cannot supply paths or domains.

Example relationship response:

```json
{"linkedAccountId":"account-id","links":{"account":{"type":"account","id":"account-id","href":"/accounts/account-id"}}}
```

## Stage 1: API references

- [x] Add the record type/path map, encoder and typed reference shape in `packages/database/records/links.ts`, with encoding and relationship contract tests.
- [x] Add links to wealth, income, budget plan/matching, transaction/recurring/insight readers and option responses. Preserve response validation and input-command compatibility.
- [x] Replace transaction presentation hash URLs with canonical links including the target ID. Retain old hash navigation for existing bookmarks.
- [x] Validate targeted domain/API tests and type checking; commit only the API slice.

## Stage 2: modal destinations

- [x] Add `packages/database/records/read.ts` with owner-scoped record lookup, mapped DTOs and necessary bounded form context; test missing, foreign, archived and later-page records.
- [x] Add an authenticated shared record page and thin dynamic routes for the paths above. Reuse existing edit dialogs; show concise read-only details for employer/Stripe records.
- [x] Extend `EntryDialog` with a direct-open mode that initializes request IDs and dirty tracking, hides the redundant trigger, and closes through the existing Save/Cancel flow. Keep unrelated dialog behavior unchanged.
- [x] Verify direct visits, close behavior, errors, unsaved edits, and navigation; commit this slice.

## Stage 3: integration and review

- [x] Audit financial API references for IDs/links and connect existing linked-record UI to server-provided hrefs where applicable.
- [x] Run domain/component suites, type checking, scoped formatting and production build. Inspect actual API responses and modal links in the local browser without altering user records.
- [x] Run spec review followed by quality review; address concrete findings and record validation and any genuine limits below.

## Design decisions

Ordinary dynamic pages were chosen over intercepted routes: the requirement is a reliable link that opens a modal on both direct visits and in-app clicks. This avoids different refresh behavior and extra parallel-slot state. Each page loads the record directly rather than paging through entire lists. Existing theme tokens, controls, dirty-dismiss feedback and haptics apply; no new animation or visual system.

## Validation and review

- API contract committed as `5e22840` (`feat(packages/database): expose financial record links`). Modal destinations, form integration, and this validation record form the second commit.
- `pnpm exec vitest run`: 427 tests passed across 60 files; one existing live integration test skipped.
- `pnpm exec vitest run --config vitest.components.config.mts`: 224 tests passed across 32 files. The 21 dialog and bill-matching tests were rerun after the final changes and passed.
- `node node_modules/typescript/bin/tsc --noEmit` passed. `pnpm exec next build` passed with all 14 destination routes present; existing `metadataBase` warnings remain.
- Scoped Biome and Git whitespace checks passed.
- Browser verification covered direct account/property URLs, an employment link clicked from a transaction, existing loan selections, dirty Close blocking, Cancel navigation, a missing-record page, and a 390px viewport with accessible footer actions. User financial records were not saved or changed.
- Inspected the live `/api/transactions` response through browser network tools: account options have actual IDs and relative `href`s; transactions include typed account references; presentation links include the target ID, type, and relative path.
- Spec and quality reviews passed after fixing archived-property context for active rentals, metadata-only dirty comparisons, and ambiguous account lookup. Account IDs shared by multiple active owned connections deliberately return unavailable instead of selecting an arbitrary record; distinguishing these would require provider-scoped account identity throughout the existing domain model.
- Screenshot: `C:/Users/bradley/.codex/visualizations/2026/10/12/01a12e36-e219-7133-9da2-f25939c37043/linked-property-editor.jpg`.
