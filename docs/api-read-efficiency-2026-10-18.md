# API read efficiency follow-up

Date: 18 October 2026. Branch: `master`. Baseline: `e48a66d`.

This follows [the cache and transaction-query work](supabase-performance-2026-10-18.md). Application changes are committed locally; this phase adds no dependencies, database schema changes, migrations, or read RPCs.

## Changes

| Area | Before | After |
| --- | --- | --- |
| Budget plan | Full source rows, a separate property collection, duplicate bank details, and a second complete editor read | Explicit fields, an owner-filtered rental/property join, shared account details, and a revision-only consistency check |
| Bank context | Entire provider JSON payload | Only loan details and lending-rate fields used by account display and payoff calculations |
| Asset loan choices | Every active bank account | Only accounts referenced by the complete active liability list, in bounded batches |
| Direct record reads | Full database rows | Typed projections for each permitted record type; Stripe synchronization credentials and cursors stay out of reads |
| Income list | Full collections downloaded before local pagination | Database pagination and exact counts, followed by bounded lookups for required references |
| Employment detail | Complete income workspace and preferences | Owned record, its permitted employer, account choices and any saved archived account |
| Rental detail | Complete income workspace and preferences | Owned record, account/property choices and saved references |
| Income matching | Editor collections, full financial schedules and Stripe connection records | Only destination identities, names, currencies, linked accounts, active rules and referenced Stripe IDs |
| Income form cache | Detail and full list responses could seed the same choices cache | Choice keys include editor scope and page size; detail responses cannot replace unrelated choices |
| Wealth data | Broad rows, including embedded vehicle images on every page | Explicit fields; images only in `all`, `vehicles`, and direct vehicle record reads |
| Vehicle page | Shared `portfolio` scope | Dedicated `vehicles` scope retains artwork; other pages keep all financial inputs without image bytes |
| Date-filtered transactions | Enriched the entire matching period, then enriched the visible page again | Read identities and dates for precise filtering, then enrich only the visible page |
| Transaction category display | Repeated catalogue reads during each shaping pass | Reuse the request's owned catalogue, including archived category appearance |
| Transaction scan counts | Requested exact counts that the scan never consumed | No count request; final feed pagination/counting remains authoritative |

Financial calculations still read complete bounded inputs. This deliberately does not replace full portfolio or budget inputs with a visible page: doing so would undercount totals. Existing transfer-aware feed RPC and atomic write transactions remain unchanged.

Ownership filters, shared-employer eligibility, archived selected references, public identifiers, cancellation, error propagation, and overflow failures are retained. Detail forms still offer the account/property choices required to edit their links. The rental/property joins validate both owners. API financial responses remain private and `no-store`.

## Live read-only comparison

Measured on the existing owner against copies of the baseline readers and their baseline helper dependencies. Bytes are summed uncompressed Supabase response bodies, not API response size, compressed network transfer, or wall-clock latency. Counts exclude unchanged direct SQL used by budget matching. No financial values or identifiers were written to the report.

| Read | Supabase requests before → after | Response bytes before → after |
| --- | ---: | ---: |
| Budget plan | 16 → 14 | 234,581 → 49,035 |
| Income page, limit 100 | 10 → 9 | 8,962 → 7,674 |
| Income page 1, limit 1 | 10 → 10 | 8,962 → 2,776 |
| Income page 2, limit 1 | 10 → 11 | 8,962 → 1,546 |
| Employment detail | 14 → 3 | 10,131 → 5,515 |
| Rental detail | 12 → 4 | 9,413 → 5,049 |
| Income matching context | 8 → 5 | 8,864 → 1,876 |
| Complete portfolio with images | 7 → 7 | 803,945 → 717,600 |
| Portfolio inputs without unused images | 7 → 7 | 803,945 → 21,223 |
| Asset loan choices | 2 → 2 | 102,455 → 9,754 |

The budget's 31-entry, 51,320-byte composed response was identical. Complete portfolio records, history references, financial summaries, and asset loan choices matched. Image-excluded portfolios matched after normalizing only `vehicle.image`; summaries matched without normalization. Income list comparisons normalized reference-employer ordering; detail records and required choices matched, and matching-context comparisons covered the fields consumed by receipt/transaction presentation.

Small income pages can require an extra reference lookup; fewer returned rows are the intended tradeoff. Query count and byte reductions do not establish an equivalent latency reduction. A single existing owner's sample does not represent every portfolio.

## Validation

Commands used installed workspace binaries to avoid unrelated package-manager or lockfile changes.

| Check | Command / result |
| --- | --- |
| Database transport regressions | From `packages/database`: `.\node_modules\.bin\tsx.cmd --conditions=react-server --test tests/budget-plan-inputs.test.ts tests/record-query-scope.test.ts tests/transaction-category-reader.test.ts tests/income-read-scope.test.ts` — **26 passed** |
| Live income joins and response schemas | From `packages/database`: `.\node_modules\.bin\tsx.cmd --conditions=react-server tests/income-read-scope.integration.ts` — **5 read-only checks passed** |
| Complete web unit suite | From `apps/web`: `.\node_modules\.bin\vitest.cmd run` — **863 passed, 1 skipped, 1 pre-existing failure** |
| Focused components | `vitest.cmd run --config vitest.components.config.mts lib/components/income.test.tsx lib/components/wealth-collections.test.tsx lib/components/asset-details.test.tsx` — **15 passed**, one existing label expectation failure and one existing module-export loading failure |
| Lint | Root `.\node_modules\.bin\biome.cmd check -- <32 changed code/test paths>` — **clean** |
| Whitespace | `git diff --check` — **clean** |
| React Doctor | Root `.\node_modules\.bin\react-doctor.cmd apps/web --verbose --scope changed` — **92/100, no issues in changed web code** |
| Database types | `tsc.cmd --noEmit --emitDeclarationOnly false` — existing `compile-holidays.ts` / `compile-suburbs.ts` schema errors; no changed-file errors |
| Web types | Same typecheck command from `apps/web` — existing dependency, export, configuration and fixture errors; no changed-file errors |
| Production build | From `apps/web`, `$env:STASH_NEXT_DIST_DIR='.next-performance-check'; node node_modules/next/dist/bin/next build` — blocked by existing `@tailwindcss/postcss` resolution |
| Browser | Employment and rental editors opened with saved choices; employment account choices populated; dialogs cancelled without saving; vehicle image loaded successfully; transaction results loaded; no browser console errors or Next.js runtime/configuration errors |

The unit-suite failure is the existing emoji condition expectation in `rule-conditions-backend.test.ts:76`. Component limitations are the existing `Model / variantOptional` label expectation and missing `@repo/setup/license/schema` export. These results do not establish a clean repository-wide build.

Tests cover multi-page inputs, foreign/archived records, bounded reference batches, saved archived employer/account/property choices, missing and failed reads, exact counts and out-of-range pages, cache scope isolation, mixed-format transaction dates, cancellation and the 10,000-record limit. A 1,000-transaction date-filter fixture now enriches only its 25-row visible page and reads the category catalogue once.

## Important implementation files

- `packages/database/income/{state,queries,detail-choices,projections,dto,read}.ts`: focused read paths and shared DTO mappings.
- `packages/database/budget/{plan-inputs,read,editor-read}.ts`: complete calculations with narrower source reads.
- `packages/database/wealth/{accounts,asset-options,rows,read,scopes}.ts`: projected account JSON, linked-account hydration and image-aware scopes.
- `packages/database/records/{owned,read,read-income}.ts`: narrow authorized detail reads.
- `apps/web/lib/transactions/server.ts` and `packages/database/transactions/categories.ts`: lightweight date selection and request-local catalogue reuse.
- `apps/web/lib/income/client.ts` and the employment/rental forms: isolated choice-cache seeds.
- `apps/web/app/components/wealth/assets/assets-provider.tsx`: vehicle image scope selection.
- New database transport tests and existing web regression tests protect these boundaries.

## Commits

- `ab00629` — `perf(packages/database): scope API reads to required records and fields`
- `f086e63` — `perf(apps/web): enrich only visible date-filtered transactions`

## Remaining limits

The production build and repository-wide checks need their existing setup/type/test failures resolved before release. Production end-to-end latency and deployed application/database region alignment have not been measured in this phase. Vehicle screens still download their embedded image; moving image storage into an independently authorized media endpoint is a separate change with storage and invalidation implications.

The established transaction connection/account caps and complete bounded category/date scans remain. They preserve current transfer and category semantics; replacing them safely needs separate evidence and scalability requirements.
