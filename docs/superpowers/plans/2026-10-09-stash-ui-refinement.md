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
