# Stash Pro Australian property valuations

## Intent

Move the realestate.com.au scraper into Stash Pro's existing pro-services
deployment and connect it to Stash's property editor and monthly valuation
history. Address search and automatic valuations require a valid subscription.
Users can disable automatic checks for each property without losing their data.

## Approach

Reuse the entitlements worker, existing credential/fingerprint authentication,
and Stash's local durable scheduler. Hosted scheduling would require access to
self-hosted databases or a new delivery protocol; browser-side scheduling would
miss closed clients. Neither fits the existing architecture. The existing
`market_data` capability covers this data service, preserving the v1 entitlement
tuple so older Stash versions remain compatible. Hosted calls always revalidate
the subscription, even on a cache hit. Active and trialing follow existing policy.

## Hosted contract

Serve only from the entitlements deployment:

- `GET /v1/properties/search?query=...`: `{ apiVersion: "1", suggestions }`.
  At most seven suggestions: `{ id, address, addressLine1, addressCity,
  addressState, addressPostcode, countryCode: "AU" }`, all strings.
- `GET /v1/properties/value?addressId=...`: `{ apiVersion: "1", addressId,
  currency: "AUD", lastUpdated, lowRangeValue, midRangeValue, highRangeValue,
  confidenceLevel, checkedAt }`. Date-only `lastUpdated`; UTC ISO `checkedAt`;
  whole AUD numbers; confidence `low | medium | high`.
- Existing pro-services error envelope and error codes. Missing estimates use
  `data_unavailable`; provider/network failures use `service_unavailable`.
- Validate parameters and provider output, bound response sizes and deadlines,
  and release browser resources. Cache successful quotes for at most 24 hours;
  never cache authorization decisions. Limit browser work per credential.
- Preserve the tested semantic extractor and regression fixtures, including the
  Wrangler function-serialization fix. Retire the standalone runtime after migration.
  Do not commit, expose, or delete unrelated secrets and personal cookies.

## Local data and ownership

- Add explicit property `countryCode`, not inferred from currency. Existing
  properties remain unknown until explicitly selected or confirmed through
  an Australian suggestion. Unknown and non-Australian properties cannot enable
  automatic valuation. The country selector uses the app's existing country
  conventions where available; otherwise use a compact labelled country control.
- Preserve `realestatePropertyId`; add input `automaticValuation: boolean`.
  Existing properties default off, preserving the old inert-reference behaviour.
  Selecting an Australian result on a Pro instance defaults new linking to on.
  An explicitly disabled existing selection stays disabled until changed by the user.
- Expose read-only `valuationSync`: `{ lastCheckedAt, nextCheckAt,
  lastErrorCode, estimate }`, nullable dates/error/estimate. The estimate uses
  the hosted value contract. Persist attempt/retry/lease state durably.
- Property create/update remains one transaction, preserving existing wealth
  command idempotency, owner locks, loan links and history. The database writer
  accepts a server-only authorization context when enabling/changing an active
  property link; its default rejects such mutations. Existing generic wealth
  routes therefore cannot bypass Pro gating. Disabling requires no subscription.
- A session-authenticated core property-command route performs fresh hosted
  entitlement checks when needed and calls the existing wealth writer with
  authorization. Browser credentials never contain the Pro product key.
- Read-only synchronization metadata cannot be supplied through asset inputs.

## Scheduling and valuation semantics

- A durable local job scans a bounded batch of due, active, opted-in Australian
  properties with IDs. The first check is due after linking; successful checks
  schedule the next calendar-month anniversary, clamped at month end. Downtime
  catches up once, without replaying missed months.
- Claim work with database leases, deterministic ordering, and expiry recovery.
  Do not hold a transaction open across external requests. Recheck ownership,
  opt-in, country, linked ID and settings revision before applying results.
- Use the displayed midpoint, retain all source figures and confidence, and
  append valuation history atomically. Prevent duplicate history on retries and
  ignore provider observations older than an existing manual valuation.
- Never write raw AUD into another currency. Use existing trusted USD-base FX
  observations to convert AUD into the property's currency with decimal SQL
  arithmetic; missing/stale FX leaves the value untouched with a visible reason.
  FX observation must be no later than the estimate date and at most seven days old.
- Failures preserve the last valid value. Persist bounded backoff; isolate an
  unavailable property from other due work. Subscription denial stops paid work.
  No remote call occurs for disabled, deleted, unknown-country or foreign properties.
- Expose useful job counters and sanitized errors through existing job history.

## Interface

Use the existing Kumo property form, with no new assets or navigation. Dials:
ENERGY 1 / RHYTHM 1 / MOTION 1. Country precedes address entry. For Pro users
with Australia selected, address search debounces, cancels stale requests,
supports keyboard selection, and populates the existing address fields and ID.
Manual entry remains available. Editing a matched address clears the stale ID.

The per-property control says `Update value monthly` with concise source and
midpoint disclosure. Show linked address/reference, last source update and check
state where relevant. Non-Pro users can see and disable an existing link, but
cannot search or enable updates. Loading, no-results, failure, disabled and
saved states must work on mobile and in both themes. Use real values only.

## Verification and delivery

Tests cover paid/unpaid/revoked access, owner isolation, malformed upstream
data, cancellation, lease recovery, retries, duplicate runs, opt-out during a
request, address relinking, stale/manual values, FX conversion and monthly
boundaries. Run the worker, core, database and web checks appropriate to each
change. Exercise the property UI and record keyboard, theme and mobile evidence.
The main agent runs the antislop delivery gate and records before/after UI changes.

Commit coherent milestones in both repositories. Preserve existing unrelated
worktree edits. No production deployment or real-user notifications are included.
Any unavailable live-provider or runtime validation must be reported explicitly.
