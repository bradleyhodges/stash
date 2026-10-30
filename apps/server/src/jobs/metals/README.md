# Precious metal prices

The Metal prices job refreshes shared GoldAPI quotes for gold (`XAU`), silver
(`XAG`) and platinum (`XPT`) at 00:05 UTC. Administrators manage its schedule,
enablement, manual runs and history in Application settings → Jobs.

Save and enable GoldAPI in Application settings, or use `STASH_GOLDAPI_API_KEY`
and `STASH_IS_GOLDAPI_API_ENABLED=true`. Disabled or missing credentials skip
claims and provider requests while preserving existing quotes and saved keys.
Instance currency selects the quote currency; `STASH_CURRENCY` overrides it.

The database reserves each metal's daily attempt before requesting its quote.
Duplicate invocations and provider failures cannot automatically repeat that
day's request. A shared limit of 100 reservations per UTC calendar month bounds
local use. Requests made elsewhere with the same key are outside this count.

Provider requests have a ten-second timeout and 64 KiB response limit.
Redirects and retries are rejected. Responses must match the requested metal,
currency and troy-ounce unit, with consistent positive per-gram and per-ounce
prices. Missing platinum session fields remain null. Validated quotes and market
fields update holding values/history atomically; observation time remains
separate from the fetch date.

Core reports honest skipped, partial or failed outcomes with bounded counts and
safe error codes. Provider payloads, credentials and raw exceptions do not appear
in job history. Inspect `stash.precious_metal_request` and
`stash.precious_metal_price` for attempt status and retained observations.
The separate Pro Market prices job does not share this provider's paid quota.

Run `pnpm --filter server test` and `pnpm --filter server typecheck`. The metals
provider/domain tests under `tests/jobs/domain/metals` use local fixtures and
do not spend the provider allowance. Current persistence coverage lives in
`packages/database/tests/precious-metals.integration.ts`.
