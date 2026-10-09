# Interface polish audit

The Accounts page is the visual reference and is protected from edits. Preserve the user's compound pay input and shared input work. Use the existing component library and real data; do not add placeholder charts or create financial records for testing.

## Completion checklist

- [x] Shared forms: readable controls, associated labels, optional contextual help, grouped amounts and schedules, masks with correct submission and validation.
- [x] Property, vehicles, other assets: scannable identity, value and finance; every supported detail remains editable.
- [x] Liabilities: balance and repayment hierarchy, appropriate progress, clear payment split.
- [x] Income: employer and rental setup, receipts, rules and Stripe settings.
- [x] Investments and super: position/value hierarchy and usable entry forms.
- [x] Bills: readable calendar and mobile agenda, useful upcoming totals.
- [x] Budget and goals: concise forms and readable lists, review previous chart work.
- [x] Transactions and overview: review chart density, filters and contextual help.
- [x] Planning: readable calculator inputs, useful results, secondary assumptions disclosed.
- [x] History and rules: clear filters, actions, table hierarchy and empty states.
- [x] User preferences and notifications: grouped settings and accessible controls.
- [x] Application settings: admin configuration, users, provider forms and delivery status.
- [x] Desktop/mobile browser review, keyboard operation, reduced motion and validation.

## Motion audit and implementation

| Area | Trigger | Intended feedback | Implementation |
| --- | --- | --- | --- |
| Form disclosures | Open/close | Reveal optional fields without losing values | Existing opacity/4px translate and chevron rotation, reduced-motion fallback |
| Page actions | Hover/press | Make interactive actions obvious | Specific colour/transform transitions, 0.96 press where appropriate |
| Filters and tabs | Selection | Preserve focus and explain the selected view | Existing tab indicator, no repeated page entrance |
| Finance cards | Hover/focus | Highlight available actions without suggesting the whole card is clickable | Local surface transition only |
| Charts | Data/period change | Keep comparisons stable | Avoid animated values and animated axes; exact values remain accessible |

## Verification rules

Use existing records for viewing and cancel form edits. Check compound fields through component tests and inspect forms at desktop and phone widths. Verify Accounts source against its starting hash. Commit only this work, preserving concurrent edits.


## Completed pass — 9 October 2026

- Raised refined workspace body, table and supporting text sizes; aligned metric baselines and section padding. Shortened repeated introductions and moved contextual explanations into help popovers.
- Kept Stash blue (`#114df7`) as the primary accent. Teal identifies incoming money, amber identifies debt or a shortfall, and neutral colours support secondary values. Removed arbitrary purple accents from the touched views.
- Consolidated money/frequency controls, added numeric and date masking, and retained supported vehicle, property, employment and finance fields. Optional sections retain their values and open when a hidden field is invalid.
- Property finance supports four linked portions. The selector preserves existing unavailable links until explicitly removed and prevents a fifth selection. Its authenticated options route reads owned liabilities and saved account data without querying Redbark.
- Dialogs keep their title and actions visible while long content scrolls. Mouse and keyboard entry starts at the first usable field; touch retains the component library's keyboard behaviour.
- Planning now uses the existing Evilcharts components with stable axes, keyboard tooltips, exact-value tables and disclosed secondary assumptions. Controlled numeric drafts preserve decimal entry and grouping without changing calculation inputs.
- Transactions have responsive filters, cash-flow trends and category breakdowns. The overview Sankey has larger labels and sufficient separation for small categories; phones show exact source/destination totals instead.
- Notification providers have individual tabs. Unsaved settings remain mounted, and validation opens the appropriate tab before focus moves to a field. Digest preview uses custom month/year controls.

## Browser evidence

Reviewed at desktop (1365 × 900) and phone (390 × 844) viewports in Chrome:

- Property and vehicle identity/value/finance layouts, complete edit forms and linked loan portions.
- Employment setup, compound pay controls, rental configuration, receipts and Stripe settings.
- Liabilities and repayment entry; investment trade entry and superannuation empty states.
- Bills calendar, Monday-first dates, current-day highlight and mobile agenda.
- Budget and goal empty states; budget form at phone width.
- Transaction filters, chart legends, exact totals and contained table scrolling. No document-level horizontal overflow in the phone checks.
- Overview Sankey, exact-amount disclosure and phone fallback.
- Planning inputs, local unsaved scenarios, chart keyboard navigation and phone chart/table layout. Typing `6.25` remains intact. A local $100,000 / 6% / $1,000 monthly scenario produces 139 months; adding $200 monthly produces 109 months and $9,293.20 interest saved.
- History tabs and existing asset valuations; transaction rules and other-assets empty states.
- Personal preferences, notification channels, admin provider settings and cached monthly digest preview.
- Representative dark-mode screens and reduced-motion emulation. Reduced-motion styles suppress workspace animation.

No financial records were created, edited or deleted for these checks. No notification was sent or enabled. Empty investment, superannuation, goal and other-asset datasets were left empty; populated data transformations and regression-sensitive controls are covered by automated tests rather than fabricated production records. This is representative browser coverage, not an exhaustive test of every data combination or external notification provider.

## Validation results

- `pnpm --filter web test`: 30 unit files / 197 tests and 7 component files / 58 tests passed.
- `pnpm --filter web typecheck`: passed.
- `pnpm --filter api typecheck`: passed.
- `STASH_NEXT_DIST_DIR=.next-verify-polish pnpm --filter web exec next build`: passed, including TypeScript and all route generation. The isolated output directory preserves the running development server.
- Targeted Biome check: 40 changed TypeScript/CSS files passed with no fixes remaining.
- `git diff --check`: passed.
- Accounts source remains byte-for-byte unchanged at Git object hash `ef65a3e82e606b379b02b423c537abc8b0204fa7`.
- The user's uncommitted `packages/design-system/components/input.tsx` changes are excluded from this pass's commits.

The build still reports the pre-existing missing `metadataBase` warning for social image URLs. Notification delivery and deployment were outside this visual verification pass.
