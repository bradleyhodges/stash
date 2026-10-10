# Transaction rule conditions

**Goal:** Add editable, sortable merchant/description phrases with visible AND groups and OR alternatives. The user authorised implementation without another review round.

**Design:** Store optional `conditions: string[][]` as OR between groups and AND within each group. Keep `pattern` as the first phrase for compatibility; absent/null conditions use the legacy pattern. Matching remains literal, case-insensitive, direction-aware, first-match-wins, with manual annotations taking priority. Limit to 20 total phrases, each 2–160 trimmed characters. Invalid explicit groups fail closed.

**Interface:** A plus button appends a phrase. Each subsequent row has an AND/OR selector. Consecutive AND rows share a visual enclosure; OR starts a separate group. Handles support pointer and keyboard sorting through the already-added dnd-kit packages. Reordering moves phrases and retains join positions, so users can move phrases into a different group. Removing the final phrase is disabled. Reopening resets unsaved edits; failed saves retain edits. Existing transaction-prefilled drafts continue working.

**Implementation plan:**

- [x] Add shared group validation, matcher and types in `packages/database/transactions`; update schemas, writes, reads, cash-flow and income classification.
- [x] Add a migration with a JSONB constraint, SQL matcher and updates to income/digest SQL consumers; verify existing rule compatibility and ownership with rolled-back fixtures.
- [x] Add `rule-conditions.ts` editor helpers and `rule-condition-editor.tsx`; wire RuleDialog and readable rule summaries.
- [x] Test AND/OR truth tables, invalid payloads, backward compatibility, classification consumers, editor operations, retries, nested review modal and keyboard sorting.
- [x] Run scoped unit/component tests, database checks and typechecks; check browser rendering and drag behaviour; commit feature on master without unrelated changes.

**Dependencies:** Use installed `@dnd-kit/react` and `@dnd-kit/helpers` for sorting. Declare their existing `@dnd-kit/dom` dependency directly to configure meaningful screen-reader announcements. Use existing design-system input groups and selectors.

**Verification:** Unit and component coverage includes invalid groups, legacy rules, transfer/income/notification consumers, group-preserving deletion, reordering, retries and nested review drafts. Rollback-only database integration checks passed against the installed migration. Browser checks covered pointer sorting, keyboard sorting, Escape cancellation and the 390px mobile layout. Escape cancels sorting without dismissing the containing dialog. The shared migration was applied as `20261010142541_transaction_rule_conditions.sql`.
