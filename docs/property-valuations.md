# Australian property values with Stash Pro

Australian properties can link to a realestate.com.au address and opt into
monthly midpoint estimates. Country is explicit; an AUD currency does not imply
Australia. Existing properties retain manual values and start with automation
off. A saved opt-out remains off when selecting another address.

## Service boundaries

The existing Pro `market_data` capability covers this feature. The version 1
entitlement tuple is unchanged. Active and trialing subscriptions follow the
current instance licensing policy.

- Hosted `GET /v1/properties/search?query=...` returns up to seven AU addresses.
- Hosted `GET /v1/properties/value?addressId=...` returns the full AUD estimate,
  source date, confidence and check timestamp. Both endpoints authenticate and
  check the subscription before any cache or provider access.
- Core `/_core/properties/search` requires a current signed-in user.
- Core `/_core/properties/command` accepts property create/update only, retains
  origin and CSRF checks, and obtains fresh Pro verification for paid changes.
- The database writer independently rejects new enablement or a changed enabled
  link unless called with the trusted server capability. Normal edits and
  disabling automation do not depend on Pro availability.

## Scheduling and money

The existing scheduler runs `property-valuations` every five minutes, processing
at most three due properties sequentially. Each request claims its own two-minute
lease. Successful checks schedule the next calendar month, clamped at month end.
Claims are rechecked transactionally before writing, so opt-out, archive, relink,
currency changes and manual valuations supersede in-flight work.

The provider midpoint updates the property value. Source range, confidence,
currency and timestamps remain available for display and audit. Applied source
observations are unique per property, address and source date. History, value and
conversion evidence commit atomically. Explicit manual values win ties because
the provider only supplies a calendar date. Source dates use Australia/Sydney;
check timestamps remain UTC.

AUD needs no conversion. Other currencies use trusted USD-base FX observations
from the same day, at most seven days before the estimate. Missing or stale FX
preserves money and retries after six hours. Missing estimates retry in seven
days; subscription denial backs off for a day; other provider failures back off
for at least an hour. Provider-wide failures stop the current batch. Errors are
visible in the property status and aggregate scheduler results.

Provider HTTP 429 responses retain their rate-limit classification and
`Retry-After` delay. The worker accepts seconds or HTTP dates, bounds the delay
to one day, and uses one hour when the provider supplies no valid delay. Stash
checks for active cooldowns before claiming another linked property. Consecutive
rate limits for the same property double its previous wait up to one day.
The property card identifies confirmed realestate.com.au limits and shows when
the scheduler may retry in the reader's timezone. Existing rate-limit records
keep their service-level description. A failed check preserves the saved value.

Application logs include the failed stage, provider status and reason, property
identifier, next eligible retry, and whether that retry was recorded. Local
exceptions retain their message, stack and cause chain with credentials redacted.
Hosted exceptions remain in Cloudflare logs and can be correlated using
`upstreamRequestId`; their validated classification reaches Stash. The log list
shows the specific failure summary before the entry is expanded.

## Rollout

1. Deploy `stash-pro/workers/pro-services` using
   `pnpm deploy:entitlements`. Its checked-in config adds `PROPERTY_BROWSER` and
   `PROPERTY_LIMITER`; existing Pro secrets/policy remain required.
2. Roll out Stash through its normal migration/startup process. Migration
   `0017-pro-property-valuations.sql` is additive and registered in the checksum
   migration runner.
3. Check the hosted provider from Cloudflare with an eligible test subscription,
   then link an AU test property and confirm history/status after a job run.
4. If a standalone `rea-pvscraper` deployment exists, retire its public routes.
   Deleting its tracked source does not remove a deployed worker.

The initial implementation did not deploy the hosted worker or migrate live-user
data. The address-search repair was deployed on 5 November 2026 and verified
through the hosted endpoint and the Stash form; see the
[repair report](property-address-search-2026-11-05.md). Rendered estimate tests use
the supplied HTML and controlled browser cases. Provider markup/access may change;
incomplete or challenged pages return errors and preserve the user's last value.

On 5 November 2026 a live valuation request reached realestate.com.au and received
HTTP 429. The worker repair now distinguishes this from subscription failure and
a generic outage. A successful live valuation has **not** been verified; provider
access remains a dependency. See the
[monthly failure and reporting report](property-monthly-reporting-2026-11-05.md).

## Validation

See the implementation reports under `docs/superpowers/plans` for the command
results, isolated database coverage, UI changes and browser delivery gate. Browser
test fixtures contain explicitly synthetic addresses and values; they are never
included in application routes.
