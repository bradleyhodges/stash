# Stripe income integration

Stash imports Stripe balance history for income attribution. It never creates charges, subscriptions, refunds, transfers or payouts. The Income page reads the local database cache; only explicit connection verification and the scheduled importer contact Stripe.

## Configure

1. Set `STASH_ENCRYPTION_KEY` for core and web to the same cryptographically random 32-byte value encoded as 64 hexadecimal characters. The combined container shares this setting between both processes. Keep it stable and back it up securely alongside database recovery material. It is a server secret, never a `NEXT_PUBLIC_` setting. Existing ciphertext is upgraded using the old `STASH_INTEGRATION_ENCRYPTION_KEY` supplied only to core during migration.
2. For a reverse proxy, set the application URL in Settings or use `STASH_INSTANCE_URL` with the exact public origin (for example, `https://stash.example.com`). Mutations reject missing or foreign origins and require the browser's submitted CSRF token to match its cookie.
3. In Stripe, create a **restricted** key with **Accounts — Read** and **Balance Transaction Sources — Read**. Leave write permissions disabled. These permissions were verified against Stripe's actual permission errors for the account and expanded balance-history endpoints.
4. In **Income → Stripe**, choose **Connect Stripe** and enter the restricted key. If a key has already been entered in `user_preferences.stripe_api_key`, leave the input blank to verify that saved key.
5. Core schedules the Stripe imports job every five minutes by default. Administrators can change its schedule, enable or disable it, request a run and inspect history in Application settings → Jobs. No cron HTTP endpoint, external scheduler or cron secret is required. Instance-level Stripe enablement remains authoritative even for manual runs.

The existing `user_preferences.is_stripe_integration_enabled` flag controls imports. The existing `stripe_api_key` column stores a versioned AES-256-GCM envelope after successful connection, bound to the owner ID. An initial plaintext restricted key entered directly into this column is accepted only during explicit verification, then replaced with its encrypted envelope. The API never returns either form of the key. Browser database roles cannot read the preferences or integration tables.

Disconnecting clears the credential and stops imports while retaining cached receipts and their attribution. Reconnecting the same Stripe account resumes its cache. Connecting a different account disables the previous account connection. The preference holds one current key per user; old account history remains available.

Changing the encryption key without re-encrypting the saved credentials makes them unreadable. For rotation, retain the old key securely while migrating envelopes, or disconnect and reconnect each account under the new key. Do not overwrite the key casually during deployment.

## Import behaviour

- Stripe API version is pinned to `2026-09-30.endive`, verified against the official changelog. API calls use the fixed HTTPS Stripe host with redirects disabled to prevent forwarding credentials elsewhere.
- History imports from the beginning in bounded pages of 100. Each run imports at most two pages for one claimed connection, with a 45-second overall budget. Larger histories continue on the next scheduled run.
- Each cycle has a fixed upper timestamp, saved cursor and fenced database lease. Cache rows and cursor updates commit atomically. Replaying a page updates its existing transaction IDs.
- After a completed cycle, the next hourly cycle overlaps seven days. Each run also refreshes at most one oldest pending transaction, independently of the overlap. New-page progress is saved first so a broken old transaction cannot block new receipts.
- Failures record safe error codes and back off, up to an hour. The Income page shows connection health and the last completed import. Core job history reports failed or partial work honestly; a failed health write also fails the job rather than being swallowed.
- Gross amount, fee and net amount remain distinct integer minor units in the cache, with the original currency. Income reporting uses Stripe's currency rules, including its special handling of ISK and UGX, rather than assuming that every currency uses cents. Missing or unsupported amounts are shown as unavailable.
- Only attribution fields are retained from expanded payment objects: source/customer IDs, description and bounded metadata. Payment methods and full billing/customer details are not stored. Metadata is limited to 50 entries with keys up to 40 characters and values up to 500 characters. Rules see metadata on the expanded payment source; customer or subscription metadata is not automatically inherited.

## Attribution and reconciliation

Configure employment and rental agreements in **Income**, then create rules from a receipt or in **Matching rules**. Rules support description matching and, for Stripe, exact customer IDs or a named metadata field. They can be restricted to a connection/account. More than one matching rule produces an explicit review state. A manual tag takes precedence, and **Reset** restores automatic matching.

Bank and Stripe receipt totals are intentionally separate. Stripe payouts are transfers, not a second income event. Mark corresponding bank payout deposits as transfers in bank rules. Stash does not infer a payout-to-bank match from an amount alone. Refunds, failed-payment reversals and fees reduce the relevant Stripe totals; no cross-currency total is invented.

Receipt reporting defaults to live mode. Test-mode Stripe receipts have their own filter and totals and are never combined with bank or live receipts. Customer IDs and metadata match case-sensitively; description rules ignore case.

This is cash-receipt tracking, not a tax return or rental arrears ledger. Expected employment/rent configuration and actual receipts remain distinct. It does not issue tenant invoices, collect rent, operate Stripe subscriptions or automatically change the user's budget. Historical metadata edits outside the import overlap are not backfilled unless the transaction is pending; rules always re-evaluate the current cached fields.

## Checks and sources

Run `pnpm --filter server test`, `pnpm --filter web test`, `pnpm --filter server typecheck` and `pnpm --filter web typecheck` after changing the contract. Preserved Stripe domain tests live under `apps/server/tests/jobs/domain/stripe`. Database rollback suites cover owner boundaries, rule conflicts, idempotency and sync leases. Use a test-mode restricted key when exercising provider-side scenarios; Stash itself only performs GET requests against Stripe.

Primary references: [balance transaction list](https://docs.stripe.com/api/balance_transactions/list), [balance transaction fields](https://docs.stripe.com/api/balance_transactions/object), [restricted keys](https://docs.stripe.com/keys/restricted-api-keys), [currencies](https://docs.stripe.com/currencies), [metadata](https://docs.stripe.com/metadata), and [Endive API version](https://docs.stripe.com/changelog/endive).
