# Pro property valuations implementation plan

> Use Superpowers implementation and review workflows. Complete each task and its tests before delivery.

**Goal:** Subscription-gated Australian address linking and reliable monthly property valuations.

**Architecture:** Pro-services owns provider access and live subscription checks.
Stash core owns credentials, authenticated commands and the scheduler. Database
transactions own property configuration, leases, observation history and values.

**Tech stack:** Existing Cloudflare Puppeteer, Zod, Fastify, PostgreSQL/Drizzle,
React, Next.js and Kumo components. No new UI framework.

**Spec:** ../specs/2026-11-05-pro-property-valuations-design.md

## Global constraints

- Only valid Pro subscriptions can search addresses or run valuation lookups.
- Only explicitly Australian, opted-in, active properties with a linked ID are eligible.
- Preserve existing user edits, authentication, ownership and wealth idempotency.
- No production deployment or external messaging. No secrets in source or logs.
- Return source dates and displayed midpoint; never fabricate a missing value.
- Use existing formatting, substantive JSDoc and focused Conventional Commits.

## Tasks

- [x] 1. Move extractor and autocomplete into `stash-pro/workers/pro-services`,
  add the two specified hosted routes, authentication-before-cache, bounded
  provider access and per-credential limits. Port regression tests and retire
  tracked standalone runtime. Validate unit tests, browser tests and builds.
- [x] 2. Extend `packages/shared/src/wealth`, `packages/database/wealth`, schema
  and migration lifecycle with country, opt-in, read-only sync state, guarded
  mutation contexts, durable claims, calendar-month scheduling, FX conversion,
  and atomic history/value application. Test migrations and transaction races.
- [x] 3. Extend core Pro wire contracts/client/service with the hosted methods.
  Add authenticated `/_core/properties/search` and `/_core/properties/command`;
  preserve session/CSRF boundaries and direct-writer guard. Add bounded property
  runner to existing job registry and normal lifecycle. Test revoked access,
  data validation, aborts, retries, opt-out and core integration.
- [x] 4. Extend property form/read models with country selection, Pro-only
  autocomplete, linked ID and opt-out. Route property create/update commands
  through core and retain existing mutation errors/cache invalidation. Display
  last successful source estimate and failures. Test form semantics and access.
- [x] 5. Review each task and the full flow, fix findings, run relevant checks,
  validate the app in a browser, record the antislop gate and interface changes,
  and commit the verified result in each repository.

## Review focus

- A forged direct wealth request must not enable paid updates.
- Opt-out, archive, currency/address changes during a lookup must invalidate its claim.
- A revoked subscriber must not receive cached provider data or new valuations.
- A source estimate in AUD must not corrupt a property stored in another currency.
- Duplicate/restarted jobs must neither duplicate history nor overwrite newer manual data.

## Progress and decisions

- Baselines: Stash c4c7b0f; Stash Pro 2fd34c3. Both contain unrelated edits.
- Ruling: Use dedicated branches in the requested working directories. Their
  existing uncommitted scaffolding is necessary context; a clean worktree would
  omit it. Stage only task-owned changes and required integration changes.
- Ruling: Reuse `market_data` for capability gating instead of changing the v1
  entitlement tuple, preserving old client compatibility.
- Ruling: Existing inert property references remain opted out on migration.
- Antislop mode: during implementation, explicitly chosen for this session.
- Builder check: `/root/design_check` found nothing important left unresolved.
- Preflight: hosted Task 1 produces the wire response consumed by Task 3;
  Task 2 produces shared schemas and store APIs consumed by Tasks 3 and 4.
  Task 3 exposes authenticated commands consumed by Task 4. Their signatures
  are fixed in the spec and database brief. Task 5 reviews all interfaces.
  No contradictory requirements found. Task 2 is isolated to shared/database;
  the main agent owns hosted service, core and interface implementation.
- Task 1: b5c5655, d3c79e5 in Stash Pro. Fresh subscription checks precede cache
  and provider access. Standalone tracked runtime retired. All deployment dry runs pass.
- Task 2: 3567ddf, aff8cc4, 6762193 in Stash. Disposable database tests cover
  authorization, lease races, idempotent history, FX and migration upgrade safety.
- Task 3: e103d59 in Stash. Core server session/CSRF integration, provider client,
  and bounded monthly runner complete; full server suite and build pass.
- Independent reviews: worker launch/cleanup deadlines and migrated same-ID
  confirmation findings reproduced and fixed. Core review found no additional
  substantive defects. Hosted/shared address limits aligned and regression-tested.
- Additional guard: provider source dates use Australia/Sydney; explicit manual
  values win same-day comparisons because the source has no time-of-day precision.
- Sequential UI implementation delegated after Task 2 to the same implementer.
  Main owns real-browser verification and the final antislop delivery gate.
- Task 4: 985723b, 4f2a220 and 987c39d. Country, address matching, opt-out,
  protected commands and source/check status are integrated. All 34 focused
  component tests pass. Keyboard reopening and measured label contrast findings
  were fixed after browser review.
- Task 5: independent UI review found no further actionable defects. The main
  agent verified the real components in a clearly labelled isolated browser
  fixture, including mobile/desktop, both themes, keyboard input, saved opt-out,
  subscription loss and empty/error results. Final web build and all four worker
  dry-run builds pass. See the validation report for scope, evidence and limits.
- Worker follow-up: 9cbfd6e contains asynchronous disconnect failures during
  bounded browser cleanup. Final hosted suite: 104 passed.
