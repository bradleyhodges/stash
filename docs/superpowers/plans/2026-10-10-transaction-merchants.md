# Transaction Merchant Implementation Plan

> Execute inline in the current session on the user-requested master branch.

**Goal:** Apply community-maintained transaction merchant rules before paid enrichment.

**Architecture:** Compile the existing YAML catalogue into portable TypeScript.
Persist per-transaction matches through the database layer, reuse merchant identities
and private image delivery, and gate paid enrichment on current rule evaluation.

**Tech Stack:** TypeScript, Zod, RE2JS, development-only YAML and Sharp, Postgres.js,
existing Next.js cron and Node test runner.

## 1. Catalogue and matcher

- [x] Add matcher contract tests in `packages/txn-merchant/tests/matcher.test.mjs`.
  Verify AND conditions, missing values, priority conflicts, decimal precision,
  Redbark minor-unit conversion and rejection of unsafe regex syntax.
- [x] Run `node --test packages/txn-merchant/tests/*.test.mjs` and observe missing behavior.
- [x] Implement `schema.ts`, `money.ts`, `matcher.ts`, `redbark.ts`, `index.ts`.
  Export `createMatcher(rules)` returning a match function with matched/unmatched/
  ambiguous results; preserve exact decimal strings through the adapter.
- [x] Implement `scripts/generate.mjs`, generated catalogue/icons/schema, and examples.
  Fail generation for invalid YAML, invalid images or failing contribution cases.
- [x] Add README/contribution instructions and CI check; run tests, generation check,
  typecheck and scoped Biome. Commit `feat(packages/txn-merchant): add validated merchant catalogue and matcher`.

## 2. Persistence and precedence

- [x] Add database integration fixtures asserting a narrow rule only relinks its own
  transaction, bundled bytes persist, rule removals restore fallback identity, and
  stale evaluations cannot consume provider quota.
- [x] Add migration for `merchant_rule_id` and `merchant_rule_version`, invalidation
  trigger and lookup index. Test with rolled-back fixtures.
- [x] Implement `packages/database/merchants/rules.ts` for bounded rematching and
  curated merchant/image/job writes in one database transaction.
- [x] Integrate ingestion in `redbark/pages.ts` and job eligibility in
  `merchants/claim.ts`; extend identity schema with catalogue provenance.
- [x] Make cron run matching before enrichment; make provider credentials optional
  until their corresponding stage is invoked. Update operator script to use the
  current database command API and expose a rules-only mode.
- [x] Run database integration, matcher, enrichment and logo tests, relevant
  typechecks and lint. Commit `feat(merchants): prioritize transaction catalogue matches`.

## 3. Final verification

- [x] Check current diff excludes concurrent unrelated changes.
- [x] Verify seed examples, generated output, production bundling where available,
  ingestion and removed-rule rematching, authentication and provider call counts.
- [x] Report exact validation results, commits and migration/deployment status.

## Verification evidence

- Catalogue check, 11 package tests and package typecheck passed.
- 59 merchant/logo/Redbark Node tests passed.
- Isolated PostgreSQL 18 integration passed, including the actual page writer,
  narrow rule scoping, version invalidation, removal, missing icons, quota fencing,
  live unmatched descriptors and provider overwrite protection. No production data changed.
- Scoped database typecheck and scoped Biome passed.
- API typecheck and a separate production Next.js build passed.
- Full database typecheck remains blocked by existing holiday/suburb scripts and
  notification integration type errors outside this change.
- Apply the committed database migration before deployment; no production migration,
  backfill or paid provider request was performed in this task.
