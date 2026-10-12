# Budget items editor

> Execute on master in reviewable stages. The user supplied the layout reference and asked for autonomous implementation without questions. Use the subagent-driven-development skill for the isolated persistence task and review, with the main agent owning the connected interface.

## Design and scope

Build a compact, category-grouped budget above the original table. Keep the existing tabs and aside composition. Account cells reuse BankLogo; numeric columns use tabular figures. Category bands make the hierarchy scannable without separate cards. Blue identifies Save; red marks expenses above monthly income. Retain the current typography, neutral surfaces, radii and category icons. Energy 1, rhythm 1, motion 2.

Editing is a local draft with an atomic save. Categories and items can be sorted with dnd-kit, including empty-category drop targets. Every category ends with a fixed Add item action. Linked income/loan amounts remain managed at their sources; their budget organisation is editable. Manual amounts can be changed inline or in a dialog. Draft allocation totals recompute immediately, including while a dialog is open. Hidden columns persist in owner preferences. Dirty navigation requires native confirmation.

Bill matching uses an owner-scoped paginated expense picker, shared merchant/description suggestions, and optional amount tolerance and interval constraints. All enabled conditions must match. A separate Bill matching tab in Transaction rules manages these rules. Matching future bank expenses also drives the current-month budget status. No rule means Needs matching. Rules must fail closed for unavailable values, unrelated owners, currencies, transfers and pending charges.

Dirty create/edit dialogs close only through Cancel or successful submission. Dismissal attempts focus and animate Cancel for approximately one second with a short repeated haptic pattern. Reduced motion skips movement. Clean dialogs dismiss normally.

## Reviewable stages

1. Persistence and domain logic: budget ordering/priority/preferences, atomic owner-validated draft command, schema migration, bank logo data, bill match rules and paid-status projection. Add meaningful schema, matcher and transaction tests, validate, commit.
2. Budget interface: draft provider, grouped table, drag handles, fixed add rows, filters/sorting/column preferences, modal draft editing, live allocation percentage, navigation protection. Preserve original table below. Validate domain/component behaviour, commit.
3. Bill matching interface and dialog protection: paginated searchable multi-selection, conservative suggestions, condition controls and separate rules tab. Shared dismissal guard and reduced-motion/haptic feedback. Validate component and integration behaviour, commit.
4. Review: spec review then code-quality review; fix findings, run relevant checks, build and browser verification. Record exact checks and remaining environment limitations.

## File boundaries

- packages/database/budget: draft commands, ordering, priority and owner preferences.
- packages/database/budget-matching: rule schemas, suggestions/matcher and owner-scoped reads/writes.
- packages/setup/supabase/migrations and packages/database/types/supabase.ts: matching schema/types.
- apps/web/app/api/budget: authenticated endpoints using existing origin/CSRF checks and safe errors.
- apps/web/app/components/wealth/budget and apps/web/lib/wealth: local edit session, display and tests.
- apps/web/app/components/wealth/rules and matching: rule-management UI and picker.
- apps/web/app/components/wealth/forms: dirty-dialog guard.

## Animation audit

| Component | Trigger and purpose | Implementation |
| --- | --- | --- |
| Filter toolbar | Edit toggle, make the transition to draft editing legible | Framer Motion opacity/translation exit and layout transition, initial false |
| Category/item rows | Drag, communicate new order and drop target | dnd-kit sortable transitions; empty category gains normal emphasis on hover |
| Cancel | Dirty dismissal, show the explicit discard action | Interruptible one-second x/y/scale keyframes and haptic taps; reduced-motion focus only |
| Allocation figures | Draft amount change, show immediate effect | Stable-width tabular numbers, existing progress component |

## Validation

Exercise ordering and cross-category moves, canceled drags, empty categories, draft conversions and totals, restore-to-clean behaviour, concurrent save rejection, ownership rollback, request idempotency, preferences persistence, filter/sort composition, merchant/amount/frequency/keyword rules, pagination/search cancellation, current-month boundaries, dirty-dialog dismissal and keyboard behaviour. Run package-scoped Vitest, TypeScript, formatting/checks and build. Use the actual app for visual checks when a signed-in local session is available. Never claim deployment or live migration without evidence.
