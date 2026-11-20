# Address search repair — 5 November 2026

## Cause

The hosted search used `fetch` with `redirect: "error"`. Cloudflare's Workers
runtime rejects that option before sending the request. Node-based mocks accepted
it, so the original tests missed the production failure. Subscription verification
was succeeding while address searches returned HTTP 503.

Core also returned a generic error without recording a property event in the log
stream read by Settings. Deploying the worker alone could not correct that gap.

## Repair

- Use `redirect: "manual"`, reject redirects and other unsuccessful responses, and
  release their response bodies. The real Workers runtime now exercises this path
  in regression tests.
- Record safe provider failure stages in Cloudflare logs. Redact query strings
  from automatic request logs so typed addresses are not retained there.
- Preserve the hosted HTTP status and a validated request UUID in the Pro client.
- Record `property.failed` for address search, property-save and monthly valuation
  failures. Settings combines the core and web log streams, with separate writers
  and rotation, bounded reads and chronological display.
- Keep cancelled searches quiet. Property events omit addresses, property IDs,
  raw URLs, response bodies and credentials. Expected unavailable data and
  subscription denials use warning severity.

## Deployment and live checks

The `stash-pro-entitlements` worker was deployed as version
`d6b280ce-d1d2-4131-8969-3fd0ab9764fc` from Stash Pro commit `c28675b`.
Existing remote secrets and variables were preserved; local secrets were not
uploaded. No other Pro worker was deployed.

- Authenticated address search returned HTTP 200 with seven suggestions.
- A no-match search returned HTTP 200 with an empty suggestions list.
- The actual Stash add-property form displayed seven matching addresses.
- Cloudflare events confirmed the new version and redacted query strings.

No property was saved or valuation changed during these checks. Live monthly
valuation retrieval was outside this address-search repair.

## Application rollout

The application-side logging changes require the updated Stash processes. Restart
the normal development launcher or deploy/restart the normal production service;
both core and web must share the resolved `STASH_LOG_DIR`. No database migration
or new environment variable is required. Existing log files remain readable.

In **Settings → Application logs**, filter for `property.failed`. Inspect its
operation, code and local status, then use `context.upstreamRequestId` to correlate
a hosted failure with Cloudflare. `context.stage` describes the Pro client's
transport, response or validation boundary; Cloudflare records the provider stage.
Failures from before this repair cannot be reconstructed in Application logs.

## Verification

The worker suite passed all 109 tests, including a real `workerd` regression for
successful, redirected and rejected provider responses. Worker type checking,
scoped Biome checks and all four Worker build dry runs passed. The six Pro client
tests passed, including status/request-ID retention and sensitive-data exclusion.

Application logging coverage includes the Fastify failure → core file → Settings
reader path, cancelled searches, save/monthly failures, independent log rotation,
expired cursors, chronological merging and bounded Unicode records.

| Command (Stash repository root) | Result |
| --- | --- |
| `pnpm --filter server test` | 402 passed; one platform-specific skip |
| `node --test apps/server/tests/dev.test.mjs docker/core-supervisor.test.mjs` | 15 passed; one platform-specific skip |
| `pnpm --filter web exec vitest run lib/notifications/application-logs.test.ts` | 18 passed |
| `pnpm --filter web exec vitest run --config vitest.components.config.mts lib/components/application-logs.test.tsx` | Seven passed |
| `pnpm --filter server typecheck` | Passed |
| `pnpm --filter @repo/observability typecheck` | Passed |
| `pnpm --filter web typecheck` | Passed |
| `pnpm --filter server build` | Passed |

Scoped Biome and whitespace checks passed. Independent review reproduced the
original large-Unicode-record failure, then verified the repair preserves legacy
records alongside core logs without duplicating them on the next poll.

Stash commits: `9f1005e` preserves safe Pro diagnostics; `eec39f9` integrates core
property failures into Application logs. The logging integration was verified in
tests, not by deliberately failing the running user's application. Its existing
processes were not stopped or restarted during this repair. See
[the logging guide](../packages/observability/README.md) for storage configuration.

## Follow-up: saving automatic property values

After autocomplete was repaired, saving a property with automation enabled could
still report that Stash Pro could not be verified. The subscription was valid.
Fastify 5.12.7 aborts its request signal on `IncomingMessage.close`, which also
fires when a normal POST body has been consumed. The property route used that
signal for its fresh subscription check, so it cancelled verification before the
authorized write. Cancellation suppression also correctly kept that misclassified
failure out of Application logs.

The property routes now use a shared response-lifetime helper extracted from the
existing setup flow. It cancels work on actual response disconnection or a bounded
deadline, without treating body completion as cancellation. The 12-second Pro
deadline uses a timeout error, making actual timeouts visible in Application logs.
The outer route deadlines log once and avoid sending a second error response.

A real HTTP POST regression reproduced the exact 503 message before the fix and
returned 200 afterward. Additional tests cover actual disconnection during Pro
verification (no authorized write) and deadline expiry after POST body completion.
An isolated HTTP route using the saved live Pro identity and production network
adapter returned 200; its injected test writer made no property database changes.

Validation: `pnpm --filter server test` passed 405 tests with one platform-specific
skip. The seven focused property/logging/request tests, server typecheck, server
build and five-file Biome check passed. The Stash application needs the updated
server process; this follow-up does not require another Cloudflare deployment.
