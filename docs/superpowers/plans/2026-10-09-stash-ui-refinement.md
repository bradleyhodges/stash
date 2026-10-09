# Stash workflow refinement

User-authorised refinement of the existing portal, informed by Redbark and the supplied grouped-table, dashboard and form references. Preserve the shell, brand colour, financial logic and cached-provider boundaries.

## Reviewable stages

1. Shared presentation and guidance: composite section headers, aligned summary rows, accessible financial explanations, grouped forms, persistent dialog actions, optional employment detail disclosure, and consistent income/planning tabs.
2. Account and receipt workflows: expandable institution groups, search/status/type filters, calendar date presets, receipt review filters, inline attribution details and scoped empty states. Regression coverage for date boundaries, freshness and classification.
3. Verify the resulting pages in Chrome at desktop and mobile widths, keyboard navigation and nested popover focus, then run formatting, web tests, type checks and a separate-output production build.

## Implementation boundaries

- Reuse installed shadcn, Kumo, Frame and EvilCharts components. No additional production dependencies.
- Align page imports with the concurrent shadcn extension migration. Do not change its shared implementation or the user's palette.
- Page-local review filters explicitly say "on this page". Receipt totals retain their full date-range/provider/currency scope. Server queries and pagination bounds stay unchanged.
- No generated financial values, provider calls on reads, or financial data mutations for visual testing.
- Existing native optional-field disclosure retains controls in the form so collapsed values are submitted.
- Expanded receipt details expose the existing assignment/rule actions without changing attribution precedence.

## Verification completed

- `pnpm --filter web test`: 121 domain/API tests and 29 component tests passed. New coverage includes receipt date boundaries and classification, combined account filters and freshness, preserving collapsed form values and revealing invalid optional fields.
- `pnpm --filter web typecheck`: passed. The production build also completed its TypeScript check.
- Scoped Biome check: all 23 changed TypeScript files passed. `git diff --check` passed.
- `STASH_NEXT_DIST_DIR=.next-verify-ui-refinement next build` from `apps/web`: passed. The existing `metadataBase` warning remains; deployment metadata was outside this UI change.
- Chrome at desktop and 390 x 844: verified account group expansion by keyboard, combined search/type filters, account activity links and the selected account after asynchronous loading, receipt review empty states, expanded attribution actions, rejected excessive custom date ranges, planning values retained across tabs, form scrolling with persistent actions, optional-field retention, and Escape/return-focus behaviour for help inside a dialog.
- Existing financial records were not changed for browser testing. Provider connections and sync endpoints were not invoked.

## Scope of the result

The account search/status filters and receipt review filters operate on the loaded page and are labelled accordingly. Date/provider receipt totals cover the complete selected period, independently of page filters. The completed shadcn migration supplies the extension components; unrelated palette and application-layout edits remain outside these commits.
