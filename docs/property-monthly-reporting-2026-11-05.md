# Monthly valuation failure and reporting repair

## Observed failure

The reported monthly failure was recorded at `2026-11-05T05:12:07.413Z`, with
hosted request ID `1469e065-c72c-4f91-8a10-088b6c429ae7`. The original worker log
also contained only `service_unavailable`; it had discarded the underlying
failure. That historical cause cannot be recovered from the retained record.

After deploying diagnostic propagation, a live request for the linked property
passed subscription verification and failed while the hosted browser navigated
to realestate.com.au. The provider returned **HTTP 429**. Request
`d6bf8dab-fe45-41aa-91bf-99b547fa26d8` retained:

```json
{
    "providerOperation": "property_value",
    "providerStage": "provider_navigation",
    "providerReason": "provider_rate_limited",
    "providerStatus": 429
}
```

This confirms the current provider failure, rather than proving the discarded
cause of the earlier request. No live valuation was applied, no financial record
was changed, and the monthly job was not forced to bypass its cooldown.

## Repairs

- The worker returns HTTP 429 / `rate_limited` for provider throttling. It honors
  bounded `Retry-After` seconds or HTTP dates and defaults to an hour when absent.
- Browser startup, setup, navigation, extraction, deadlines, cache access and
  response validation retain separate failure stages and original local causes.
- Safe classification travels in additive headers, preserving the existing
  strict JSON contract and compatibility with older clients.
- Monthly application logs identify the failed property, stage, provider status,
  consequence, next eligible retry and whether retry persistence succeeded.
  A second storage failure retains both errors.
- The log list displays the specific summary immediately. Expanded records keep
  the diagnostic detail, and older records still display their existing message.
- Background jobs, market refreshes, backups, notifications, recovery, logos,
  request boundaries, startup, snapshots, settings, RBA fallback and logging
  storage retain operational causes instead of discarding exceptions.
- GoldAPI, merchant enrichment and Redbark imports preserve their underlying
  exceptions through existing wrappers and report contained item failures with
  run, item, stage and retry context. Public workflow codes remain unchanged.
- Credentials are redacted and records remain bounded. Notification reporting
  excludes recipient destinations, content and raw provider bodies. Configured
  API keys are removed before truncation can expose a partial key.

The shared logging contract is documented in
[the observability guide](../packages/observability/README.md).

Stash implementation commits:

- `735a97b1`: property failure causes, stages and retry persistence.
- `c175c317`: explicit provider cooldown explanations.
- `7e9641c6`: backup and notification diagnostics.
- `cc21ebae`: core job/service/web failure reporting.
- `e157d977`: extraction-failure contract compatibility.
- `e3f5a67c`: specific failure summaries in the log list.
- `4b7a032d`: GoldAPI, merchant and Redbark causes and safe provider-key redaction.

## Deployment and limits

Stash Pro commits `bd45c0b`, `ee5bc49` and `1e66d85` implement the worker repair,
including safe database RPC boundary diagnostics.
`stash-pro-entitlements` was deployed at `2026-11-05T05:44:16Z` with version
`64ed1d38-b2a3-4938-97c9-1e3ec78f1e08`. Cloudflare's deployment API confirmed
100% traffic on this version. Existing live variables and secrets were preserved.
An authenticated post-deployment entitlement check succeeded in 466 ms, confirming
the trial subscription and property feature remained eligible. It did not call
the valuation provider or modify property data.

The Stash changes require the updated application processes. Logging tests
exercise core errors through file storage and the Settings reader. Old entries
cannot acquire diagnostics that were never recorded.

The underlying live valuation remains blocked by realestate.com.au's HTTP 429.
The corrected error classification and cooldown do not establish reliable
provider access. The previous property value remains available; a successful
live monthly refresh still requires verification after the provider accepts the
request. No CAPTCHA or access-control bypass was added.

REA's [official partner documentation](https://partner.realestate.com.au/)
directs market insights, AVMs and property reports to PropTrack.
[PropTrack describes API-driven valuations and its customer onboarding route](https://www.proptrack.com.au/support/faqs/).
Supported provider access is the next route to evaluate if page access remains
blocked; no substitute provider, credentials or valuation source were invented.

## Validation

- Worker `pnpm test`: 126 passed, including rendered-page, cancellation,
  throttling, cache/validation and real Workers-runtime transport regressions.
- Worker `pnpm typecheck`: passed.
- Worker `pnpm build`: all four deployment dry runs passed.
- Worker scoped Biome and whitespace checks passed, including the final RPC
  diagnostic follow-up.
- Stash `pnpm --filter server test`: 434 passed and one existing
  environment-dependent skip after the complete provider-reporting follow-up.
- Server, observability, notifications and Redbark typechecks: passed. Server
  build: passed.
- Focused job tests: 101 passed. `pnpm --filter @repo/redbark test`: 122 passed.
  Updated application log reader/redaction tests (`pnpm exec vitest run
  lib/notifications/application-logs.test.ts` from `apps/web`): 20 passed.
- Focused web reporting/configuration/RBA tests: 43 passed.
- Log viewer component tests: eight passed, including the previously failing
  collapsed-row summary regression. Its scoped Biome check passed.
- Full web typecheck is blocked by two errors in concurrent, unrelated
  `net-worth-hero.tsx` edits (lines 175 and 176, string supplied where number is
  expected). Those edits were preserved.
- Real notification delivery and remote backup uploads were not exercised.

## Interface review

| Before | After |
| --- | --- |
| The collapsed property failure row showed only a generic event message. | It shows the validated failure summary, including provider and HTTP status; the eight component tests cover this and the existing controls/states. |

The existing Stash log layout, typography, colors and interactions provide the
design direction. The change supplies specific content to that existing layout;
it adds no assets, navigation, decorative effects or controls.

Scoped delivery checks:

- PASS: the collapsed row shows the actual provider/status summary; reproduced
  the missing-summary failure before the change and passed the regression after it.
- PASS: old entries retain their message fallback; existing pause, resume,
  loading, empty, unavailable, reconnect and cancellation tests pass.
- PASS: the change uses existing text styling and controls, with no assets,
  navigation or fabricated product content added.
