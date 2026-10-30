# Instance Pro issue notifications

## Implementation

The core Pro service's durable `reportIssue` callback now has a production adapter in
`apps/server/src/services/notifications/pro-issues.ts`. Construction performs no I/O;
the existing notification package is imported only when an issue is reported. The
adapter validates the safe issue DTO, hashes its code and persisted start time into
an episode key, and sends only that key plus a fixed licensing/connectivity category
to the queue. It never passes credentials, product keys, fingerprints, provider
messages, financial data, or instance metadata into notification content.

`packages/notifications/pro-issues.ts` uses the existing preference model and durable
delivery queue. The new `pro_issue` event is explicitly selected per channel. Existing
empty selections remain empty; migration 0013 only extends the queue's event CHECK.
The current settings panel exposes “Stash Pro issues” only to administrators. Both
enqueue and delivery require a current user with the administrator role. The worker
rechecks channel enablement and current preferences before transport. Existing email,
push, private Discord webhook and SMS destinations are unchanged.

Each current push device has its own stable delivery identity. Per-owner locks and
unique queue keys prevent concurrent/restarted reports from duplicating deliveries.
Different episodes are limited to one per administrator/channel every six hours, in
addition to the queue's existing 20-deliveries/day channel cap. A capped or failed
enqueue remains unacknowledged by the Pro service and retries on its next entitlement
check. Recipient reads use keyset pages of 50; enqueue statements and locks are bounded
to two seconds and one second respectively. Cancellation checks prevent a cancelled
enqueue transaction from committing.

The notification worker retains its existing durable retry policy: known rejection
such as provider 429 is retried with the same delivery identity, up to four attempts;
uncertain provider acceptance is recorded as uncertain instead of risking duplicate
SMS/Discord delivery. Pro-specific configuration/read failures defer the delivery.
Delivery history retains safe status/error codes. A queued alert uses “a recent check”
copy and links to `/settings/application#pro`, so it remains truthful after recovery.
No recovery alert is emitted: the callback does not durably model a recovered episode,
and an extra message would be unsolicited. Current Pro status records recovery, and
previously confirmed local entitlements are preserved throughout outages/revocation.

## Runtime integration and independent review

`apps/server/src/index.ts` now passes `createProIssueReporter()` into
`createInstanceServices`. Composition forwards it into `createProService`; the existing
notifications job delivers the queue. No additional timers or credentials are needed.
Parent independently reviewed authorization, transaction locks, cancellation, bounded
queries, preference defaults, migration scope, safe content and retry behavior. No
blocking findings remained. Parent reran the adapter and native database suite (15
passed), server typecheck, and compiled runtime smoke (one passed). The latter confirms
the production adapter still allows startup before database/secret availability.

## Validation (2026-10-30)

- Red: adapter and isolated database tests failed on the absent production module
  before implementation.
- `pnpm exec tsx --conditions=react-server --test tests/notifications/pro-issues.test.ts tests/pro/service.test.ts`
  from `apps/server`: 14 passed, including four new adapter/restart tests.
- `pnpm exec tsx --conditions=react-server --env-file=../../packages/database/.env --test tests/notifications/pro-issues.integration.ts`
  from `apps/server`: ten scenarios plus their wrapper passed. A uniquely named empty
  database is created and dropped. All transport calls are injected; no notification
  is sent. Covers role/opt-in, concurrent dedupe, rate-limit retry, cooldown, demotion,
  preference changes, configuration failure, global channel disable, daily queue cap,
  uncertain acceptance, owned push devices, and cancellation while the owner is locked.
- `pnpm exec vitest run lib/notifications` from `apps/web`: 132 existing tests passed.
- `pnpm exec vitest run --config vitest.components.config.mts lib/components/pro-notification-preferences.test.tsx`
  from `apps/web`: two tests passed for administrator-only visibility and explicit opt-in.
- `pnpm --filter @repo/database test:migrations`: 11 passed, including native upgrade,
  repeated initialization and migration checksum behavior.
- Server and notification package typechecks passed. Scoped Biome and diff whitespace
  checks passed.

Independent review and production composition smoke validation are complete. No
deployment, real notification, production schema migration, or live data write occurred.
