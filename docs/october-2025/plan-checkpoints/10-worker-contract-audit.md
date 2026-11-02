# Current worker and core contract audit

Independent read-only review completed on 2026-10-30. The current working source
in the separate `workers` repository remains compatible with the root core Pro
and logo clients. No actionable contract drift was found. This approval covers
the reviewed source, not identification of the code currently running remotely.

The worker repository had substantial concurrent, uncommitted user changes on
top of `ad88de5dcc88ffcd79295d344c91249f774fe0e8`. Those changes were inspected
against HEAD and preserved; the review made no worker edits, commits, deployments,
database mutations, or real notification requests.

## Boundaries checked

- Activation, entitlement, market-data, heartbeat and remote-backup paths align
  with the core client. Protected requests retain the bearer credential and
  versioned fingerprint headers. Public errors map to the existing safe core
  error codes.
- FX and quote payloads preserve decimal strings, missing observations,
  timestamps, currencies and explicit coin or troy-ounce units. Long decimal
  values were exercised without conversion to floating-point numbers.
- Remote reservation, completion, status, current-pointer and download metadata
  agree on identifiers, hashes, encryption, recovery-key identifiers and sizes.
  Remote uploads retain their separate 512 MiB ceiling. Signed upload/download
  grants pass the core's pinned-origin, bucket, path, method, header and expiry
  checks.
- Logo ingestion and lookup agree on domain/provider/hash inputs, status bodies,
  bounded WebP output and digest headers. Both sides produce the same normalized,
  namespaced merchant-name hash. No transaction data enters this contract.

## Validation actually run

- From `workers/pro-services`:
  `node --test tests/contract.test.ts tests/http.test.ts tests/operations.test.ts tests/transport.test.ts`
  — 21 passed.
- From `workers/logo-services`:
  `node --test tests/contract.test.ts tests/worker.test.ts tests/providers.test.ts tests/transport.test.ts`
  — 15 passed.
- An in-memory integration harness imported the actual current worker handlers
  and root clients through Node/tsx. It exercised 11 Pro operations, four public
  error mappings, decimal preservation, signed-grant validation, logo lookup,
  contribution and merchant-hash lookup. It generated a valid WebP fixture and
  injected all provider, database and storage transports. All checks passed;
  no live network calls were used. The temporary harness was not retained.

## Live-state distinction

Earlier deployment statements in `04-pro-workers.md` and the checkpoint index
are historical and must not be used as the current live-state inventory. The
parent's separate read-only audit reports that all five workers/domains, rate
limits, required secrets and the once-per-minute heartbeat cron are present,
and the Supabase tables are already applied. This reviewer did not repeat that
live inspection or independently establish deployed source revisions.

The parent found the `NOTIFICATIONS` service binding absent and is investigating
the delivery adapter and account preferences. Contract compatibility does not
establish working notification delivery. No deployment or configuration changes
were authorized or performed by this review.
