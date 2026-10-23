# Precious metal prices

`GET /cron/metals` refreshes one shared GoldAPI.io quote each for gold (`XAU`),
silver (`XAG`), and platinum (`XPT`). Both Vercel and the local API cron worker use
the daily `00:05 UTC` schedule in `apps/api/vercel.json`.

Add the GoldAPI key and enable GoldAPI in Application settings. Deployment overrides
are `STASH_GOLDAPI_API_KEY` and `STASH_IS_GOLDAPI_API_ENABLED=true`; credentials are
never sent to the browser. The route uses `CRON_SECRET` bearer authentication.
An authenticated invocation with GoldAPI disabled or without a key skips all work,
preserving saved credentials and existing quotes. The database
`instance_config.currency` selects the quote currency, initially `AUD`; `STASH_CURRENCY` overrides it.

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
