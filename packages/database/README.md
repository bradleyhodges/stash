# Database and financial API code

Application behaviour belongs in TypeScript in this repository. Supabase service-client queries read cached tables; PostgreSQL transactions keep related writes atomic. Both clients are server-only and bypass RLS, so every query must use the authenticated owner passed by the API, never an owner supplied in a request body.

## Finding wealth behaviour

| Change | Source |
| --- | --- |
| Bank names, balances and institution logos | `wealth/accounts.ts` |
| Response fields, pagination and parent names in history | `wealth/read.ts` |
| AUD totals, currency exclusions and freshness | `wealth/summary.ts` |
| Assets, valuation history and inline finance | `wealth/assets.ts` |
| Liabilities, linked accounts and payments | `wealth/liabilities.ts` |
| Trades, dividends and super contributions | `wealth/investments.ts` |
| Budgets, goals and planning settings | `wealth/planning.ts` |
| Current portfolio snapshots and scheduled captures | `wealth/snapshots.ts`, `wealth/jobs.ts` |
| Validated inputs and response contracts | `wealth/schemas.ts`, `wealth/types.ts` |
| Transaction routing, idempotency and request limits | `wealth/write.ts` |

The web entry point is `apps/web/app/api/wealth/route.ts`. Its authentication/error adapter is `apps/web/lib/wealth/server.ts`. Bank logos come from `redbark_account.institution_logo` in the cached database. Reading the accounts page does not contact Redbark.

## Transactions

Set server-only `DATABASE_URL` in both web and API environments to the Supabase transaction pooler connection string. Never prefix it with `NEXT_PUBLIC_`. Prepared statements are disabled for transaction pooling and each process has a small connection pool. TLS verifies the server hostname and the bundled public Supabase root certificate. Other database deployments can supply a PEM root certificate in `DATABASE_SSL_CA` (literal newlines or escaped `\n`). No password or private key belongs in source control.

`inTransaction` uses transaction-local statement, lock and idle timeouts, because poolers do not accept these as startup parameters. `lockOwner` serializes writes for one owner. Existing advisory locks are retained during rolling upgrades. Request IDs and the original result are stored in the same transaction as ledger changes. Retry the same body with the same request ID after an uncertain response. Snapshot transactions use repeatable-read isolation so a provider refresh cannot split the captured portfolio across different observations.

## Income and Stripe

Income response fields and reference pagination live in `income/read.ts`; cached receipt selection is in `income/receipts.ts`. `income/matching.ts` contains attribution, ambiguity, date conversion and currency totals. `income/write.ts` owns employer, employment, rental, rule and assignment writes. `income/validation.ts` makes ownership and linked-account currency requirements explicit.

Stripe connection changes are in `stripe/connections.ts`. `stripe/store.ts` owns atomic cache batches, cursor checkpoints and worker leases. `stripe/client.ts` is the only Stripe API reader; `stripe/sync.ts` coordinates imports. Page reads never contact Stripe. Amount conversion is provider-specific in `stripe/money.ts`.

Transaction annotations, rule changes and recurring-payment decisions live in `transactions/write.ts`. Recurring suggestions are derived from cached owned receipts by `apps/web/lib/transactions/server.ts`; accepting one writes its budget and decision in one transaction.

Redbark import leases, jobs and page checkpoints live in `redbark/commands.ts`, `redbark/queue.ts` and `redbark/pages.ts`. Merchant identification quotas, retries and image caching live in `merchants/claim.ts` and `merchants/write.ts`. Their cron routes inject these transaction functions into the workers; neither store calls an RPC.

Notification settings, roles, delivery leases and cached digest calculations live in `packages/notifications/repository`. See [notification setup](../../docs/notifications.md).

Migrations remain in `packages/setup/supabase/migrations` for reproducible schema history. Existing projection and integrity triggers maintain cache relationships. Historical RPCs remain available for older deployments during rollout; current application routes use repository code.

## Verification

From the repository root, run `pnpm --filter web exec vitest run lib/wealth`, `pnpm --filter web typecheck` and `pnpm --filter api typecheck`.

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
