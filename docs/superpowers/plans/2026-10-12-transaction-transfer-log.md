# Transaction transfer log implementation plan

**Goal:** Keep confirmed transfers together, show pending charges first, and make account references easy to follow.

**Architecture:** Identify reciprocal transfer pairs from owned cached records before pagination. Keep original transaction classifications and edits intact. Return optional pairing metadata with prefixed public IDs, and count grouped entries separately from transaction records. Reuse the existing BankLogo component and account hash navigation.

**Stack:** Next.js 16, React, Supabase/PostgreSQL, TypeScript, Vitest, existing Kumo components.

## Decisions

- Pair only exact opposite amounts in the same currency, on different owned accounts, within three days, with corroborating transfer reference or account evidence. Cross-bank ownership is sufficient; bank names need not match. Ambiguous candidates stay separate.
- Keep each pair on one page, outgoing first. Filtered-out rows stay hidden. Pending records form the first partition before pagination; do not combine pending and posted records.
- The incoming row retains its review action and amount. Hide its visual date, retain an accessible date, and place a down/right arrow before its own bank logo.
- Account-column links use `/accounts#account-<prefixed ID>`. Seek the target after loading, scroll and focus it, then highlight it yellow for 500 ms. Reduced-motion users receive a static highlight.
- Preserve the existing compact table density, colours, typography and mobile layout. The arrow communicates movement; the short highlight identifies a navigation destination. No decorative page animations or new dependencies.

## Stages

- [x] Add pairing/pagination regression cases and implement the cached feed. Rehearse any schema migration before applying it.
- [x] Add optional transfer metadata and safe account logos to transaction responses. Verify every public identifier remains prefixed.
- [x] Update transaction rows, grouped pagination and account navigation. Test incoming-row layout, original actions, missing logos and delayed targets.
- [x] Run relevant tests, type checks and production builds; inspect desktop/mobile rendering and reduced motion. Commit coherent stages on master, excluding unrelated budget/workspace edits.

## Verification

Tests must cover cross-bank pairs, different owners/currencies, pending/posted differences, ambiguous equal amounts, date windows, filters selecting one leg, page boundaries, and late-loaded account anchors. Existing exports continue to contain each original transaction once. No external provider calls are needed to identify cached transfers.

## Results — 12 October 2026

- Transaction unit suite: `pnpm --filter web exec vitest run lib/transactions` — 142 tests passed, including public identifiers and HTTP ownership boundaries.
- Focused component suite: transaction rows, titles, pagination, accounts and linked records — 35 tests passed.
- `pnpm --filter @repo/database test:transaction-feed` — passed against disposable local PostgreSQL 18, with 5,410 fixture records. Page query 57 ms; EXPLAIN ANALYZE 55 ms, 152 shared buffer hits and no temporary I/O. Fixtures rolled back.
- Restored real dataset rehearsal: 5,392 records, 5,308 logical entries (84 pairs). Page query 96 ms cold / 84 ms warm. Existing ownership indexes suffice for this workload; JIT disabled for this function to avoid compilation overhead under stale statistics.
- Migration `20261012103850_transaction_feed_groups.sql` applied to the linked Supabase project. Live counts agree with rehearsal; all 24 pending transactions precede posted records. Functions are security invoker, service-role-only, parameter-bounded and use an empty search path.
- Signed-in browser: confirmed the two ANZ loan pairs in the supplied example, outgoing above incoming, with hidden incoming dates and individual review actions. Account-column logos use Brandfetch and nicknames. Desktop and 390 px mobile layout inspected; mobile document width remains 390 px.
- Actual account navigation focused the loaded row; browser computed style confirmed the yellow animation lasts 0.5 seconds and its marker expires. With reduced motion enabled, the static cue has opacity 1 and no animation. Temporary browser emulation was restored.
- Changed-file Biome checks passed. API typecheck passed. Web build compiled successfully, then failed type checking on pre-existing budget category icon tests (`budget-category-icon.test.tsx` and `budget-category-icons.test.ts`). Database typecheck remains blocked by existing suburb/public-holiday generator references. Unrelated budget/workspace changes were preserved.

Pairing is intentionally conservative: exact amount and currency plus shared transfer reference or full owned-account evidence, with reciprocal uniqueness. Amount-only matches remain separate. Currency conversion, fees and split transfers cannot establish a pair. This feature does not rewrite budget or cash-flow classifications.
