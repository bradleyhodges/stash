# Precious metal prices

`GET /cron/metals` refreshes one shared GoldAPI.io quote each for gold (`XAU`),
silver (`XAG`), and platinum (`XPT`). Both Vercel and the local API cron worker use
the daily `00:05 UTC` schedule in `apps/api/vercel.json`.

Set `GOLDAPI_API_KEY` in the API app's server environment. It is never sent to the
web application. The route uses the existing `CRON_SECRET` bearer authentication;
an authenticated invocation without a provider key skips all work. The database
`instance_settings.currency` selects the quote currency, initially `AUD`.

The database reserves each metal's daily attempt before requesting its quote.
Duplicate invocations and provider failures cannot automatically repeat that
day's request. A shared limit of 100 reserved requests per UTC calendar month
protects the free plan. Three daily requests use at most 93 requests in a 31-day
month. Requests made elsewhere with the same key are outside this local count.

Each provider request has a ten-second timeout and a 64 KiB response limit.
Redirects are rejected, and requests never retry. Responses must match the
requested metal, currency and troy-ounce unit, with consistent positive per-gram
and per-ounce prices. Platinum's unavailable session fields remain null. The
database retains the original validated quote and the structured market fields,
then updates holding values and their history atomically. Provider observation
time remains separate from the date the quote was fetched.

Failures return a generic error or partial result with HTTP 503, and Sentry
receives a fixed diagnostic message. Provider payloads, credentials and raw
exceptions are never included in those diagnostics. Successful duplicate runs
report skipped work. Inspect `precious_metal_request` for attempt status and
`precious_metal_price` for retained observations.

Provider contract: [GoldAPI.io OpenAPI specification](https://www.goldapi.io/openapi.json)
and [current endpoint reference](https://www.goldapi.io/llms.txt). The supplied
live response examples also define the unit, spread, range and per-unit fields.

Run the provider and authenticated handler tests with `pnpm --filter api test:metals`.
They use local mock responses and do not spend the provider request allowance.
