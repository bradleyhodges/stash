# Database and financial API code

Application behaviour belongs in TypeScript in this repository. Parameterized Drizzle queries read cached PostgreSQL tables; transactions keep related writes atomic. The shared pool is server-only. The restricted server role can access application records through server policies, so every query must use the authenticated owner passed by the API, never an owner supplied in a request body.

## Finding wealth behaviour

| Change | Source |
| --- | --- |
| Bank names, balances and institution logos | `wealth/accounts.ts` |
| Response fields, pagination and parent names in history | `wealth/read.ts` |
| AUD totals, currency exclusions and freshness | `wealth/summary.ts` |
| Assets, valuation history and inline finance | `wealth/assets.ts` |
| Vehicle/property identity fields and owned running-cost budget options | `wealth/types.ts`, `wealth/schemas.ts`, `wealth/read.ts`, `wealth/assets.ts`, `wealth/asset-options.ts` |
| Liabilities, linked accounts and payments | `wealth/liabilities.ts` |
| Trades, dividends and super contributions | `wealth/investments.ts` |
| Budgets, goals and planning settings | `wealth/planning.ts` |
| Current portfolio snapshots and scheduled captures | `wealth/snapshots.ts`, `wealth/jobs.ts` |
| Validated inputs and response contracts | `wealth/schemas.ts`, `wealth/types.ts` |
| Transaction routing, idempotency and request limits | `wealth/write.ts` |

The web entry point is `apps/web/app/api/wealth/route.ts`. Its authentication/error adapter is `apps/web/lib/wealth/server.ts`. Bank logos come from `redbark_account.institution_logo` in the cached database. Reading the accounts page does not contact Redbark.

## Asset form coverage

Vehicle forms capture make/model, model/build year, colour, VIN/chassis number, registration and garaging regions, annual kilometres, accessories value, condition (1 = very poor; 10 = pristine/as new), and registration/insurance/servicing budget links. Property forms capture both address lines, suburb/city, state, postcode, move-in/out dates and the optional realestate.com.au property reference. Other assets and super accounts expose all current user-editable domain columns. IDs, owners, timestamps and archive markers are system-managed.

The legacy `is_manage_value` column is preserved but deliberately has no editable UI: an automatic valuation provider is not implemented. Saving a property reference, condition or accessory value does not imply automatic valuation or add value twice. Rental configuration remains in Income. Optional detail keys omitted by an older client are preserved; explicit null clears them. Budget associations are checked for ownership, active expense status and matching currency inside the asset transaction. Form fields live in `apps/web/app/components/wealth/asset-detail-fields.tsx`; budget choices use `/api/wealth/asset-options`, independently of portfolio pagination.

Run `pnpm exec tsx tests/asset-details.integration.ts` from this package with `NODE_OPTIONS=--conditions=react-server` for rollback-only persistence verification.

## Transactions

Core and the supervised Next process use server-only `DATABASE_URL` or `STASH_DATABASE_URL_FILE`; a direct URL takes precedence. The supplied Compose file sets a restricted runtime URL and a separate core-only `MIGRATION_DATABASE_URL` for migrations, full backups and recovery. Both identify the same database; the supervisor excludes the owner URL from Next. Never prefix connection details with `NEXT_PUBLIC_`. Each process shares a bounded pool (five connections by default), with connection, idle, statement and lock timeouts. See `connection-settings.ts` for validated limits. Set `DATABASE_SSL=true` to verify TLS; `DATABASE_SSL_CA` optionally supplies a PEM trust root. TLS options in connection URLs are rejected to prevent conflicting policies.

`drizzle/schema.ts` maps the imported `stash` schema. `drizzle/client.ts` shares the transaction pool; `drizzle/query.ts` binds values and preserves numeric/date JSON contracts. Queries are cancellable and paginated; financial responses remain private/no-store. Cached bank/provider data is read locally without triggering provider requests.

Core runs migrations automatically before admitting dynamic traffic. `db:migrate` remains available for explicit development/operator use with an administrator connection. `drizzle/bootstrap/schema.sql` is the schema-only fresh-install baseline; numbered files under `drizzle/bootstrap` are checksum-verified upgrades. The runner serializes concurrent deployment attempts and rolls back the entire batch on failure; failed startup migration keeps core unready. Do not use schema push against an existing installation or change applied migration files.

`inTransaction` uses transaction-local statement, lock and idle timeouts, because poolers do not accept these as startup parameters. `lockOwner` serializes writes for one owner. Existing advisory locks are retained during rolling upgrades. Request IDs and the original result are stored in the same transaction as ledger changes. Retry the same body with the same request ID after an uncertain response. Snapshot transactions use repeatable-read isolation so a provider refresh cannot split the captured portfolio across different observations.

## Income and Stripe

Income response fields and reference pagination live in `income/read.ts`; cached receipt selection is in `income/receipts.ts`. `income/matching.ts` contains attribution, ambiguity, date conversion and currency totals. `income/write.ts` owns employer, employment, rental, rule and assignment writes. `income/validation.ts` makes ownership and linked-account currency requirements explicit.

Stripe connection changes are in `stripe/connections.ts`. `stripe/store.ts` owns atomic cache batches, cursor checkpoints and worker leases. `stripe/client.ts` is the only Stripe API reader; `stripe/sync.ts` coordinates imports. Page reads never contact Stripe. Amount conversion is provider-specific in `stripe/money.ts`.

Transaction annotations, rule changes and recurring-payment decisions live in `transactions/write.ts`. Recurring suggestions are derived from cached owned receipts by `apps/web/lib/transactions/server.ts`; accepting one writes its budget and decision in one transaction.

## Cash-flow charts

`GET /api/transactions/insights?from=YYYY-MM-DD&to=YYYY-MM-DD` accepts optional `account` and literal description `search` filters. It requires a session, rejects ownership parameters, returns private/no-store JSON and accepts at most 366 days. `transactions/insights.ts` queries the saved bank feed with both account and connection ownership checks. It fetches complete pages up to 10,000 records and returns an explicit 422 if the period exceeds that bound; totals are never silently truncated to the visible transaction page.

`transactions/cash-flow.ts` owns the response contract, exact-cent aggregation, Monday-based time buckets, category grouping and balanced Sankey projection. `transactions/classification.ts` applies the same manual-first category rules as the transaction list. Income attribution reuses `classifyIncomeCandidates` in `income/receipts.ts`. Transfers, ignored receipts, unavailable amounts and non-AUD currencies are excluded with coverage counts. Only posted bank activity is included; Stripe receipts stay separate to avoid adding a receipt and its bank payout twice. Unmatched credits, refunds and borrowing remain **Other credits**, never assumed to be salary. Report dates use the same Perth calendar as Income. Surplus/shortfall is a flow difference, not a measured balance change or investment return.

Overview uses a Sankey with a mobile amount-list alternative. Transactions uses adaptive daily/weekly/monthly bars and a category doughnut, with exact-value disclosures and an explicit reporting basis. UI code is in `apps/web/app/components/wealth/cash-flow-panel.tsx` and `cash-flow-plots.tsx`. Chart code loads on demand, decorative motion respects reduced-motion preferences, and data shapes do not animate from zero.

Redbark import leases, jobs and page checkpoints live in `redbark/commands.ts`, `redbark/queue.ts` and `redbark/pages.ts`. Merchant identification quotas, retries and image caching live in `merchants/claim.ts` and `merchants/write.ts`. Core's internal job adapters inject these transaction functions into the workers; neither store calls an RPC.

Instance settings and encrypted secrets live in `instance-config/` and the singleton `stash.instance_config` table. Runtime reads cache for five seconds and apply exact `STASH_` column-name overrides. Admin writes serialize with role changes, validate a versioned partial patch and encrypt secret fields using `packages/crypto`. See [Instance configuration](../../docs/instance-configuration.md) for migration and field mappings.

Notification roles, delivery leases and cached digest calculations live in `packages/notifications/repository`; its settings adapter uses the shared instance repository. See [notification setup](../../docs/notifications.md).

Historical Supabase migrations remain under `packages/setup/supabase/migrations` for reference only. Current migrations live under `drizzle/bootstrap`. Projection and integrity triggers maintain cache relationships; current application routes use repository code.

## Verification

From the repository root, run `pnpm --filter web exec vitest run lib/wealth`, `pnpm --filter web typecheck`, `pnpm --filter server typecheck` and `pnpm --filter server test`.

To compare cached read responses and verify atomic writes against the configured database, run from `packages/database`:

```powershell
$env:NODE_OPTIONS='--conditions=react-server'
pnpm exec tsx tests/wealth.integration.ts
pnpm exec tsx tests/income.integration.ts
pnpm exec tsx tests/stripe.integration.ts
pnpm exec tsx tests/transactions.integration.ts
pnpm exec tsx tests/queues.integration.ts
pnpm exec tsx tests/notifications.integration.ts
```

The integration test creates isolated owners inside a transaction, checks ownership, idempotency, decimal precision and chronological guards, then rolls back all fixture data. It does not contact financial providers or change existing portfolios.

Queue verification also temporarily locks the consumer lease and quota rows inside its rollback transaction. Run it away from active imports to avoid briefly delaying a worker.
