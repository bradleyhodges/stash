# Redbark consumer

Core imports the configured Redbark v2 account into the local PostgreSQL cache.
Redbark remains authoritative: the worker only reads upstream data. It does not
request provider refreshes, create destination syncs or change upstream records.

The Bank snapshot job starts or resumes an hourly cycle at minute zero UTC.
Bank queue resumes existing work every five minutes without creating a cycle.
Both share a scheduler group and the existing domain lease. Administrators can
change schedules, run jobs and inspect results in Application settings → Jobs.

## Configuration and coverage

Use the instance's Redbark API key, or its `STASH_REDBARK_API_KEY` environment
override. An absent key skips work before claiming the queue. The optional
`REDBARK_API_BASE_URL` accepts only `https://api.redbark.com/v2` with an optional
trailing slash; credentials, queries, fragments and other origins are rejected.
Requests use the configured network layer and instance request timeout.

One instance processes one configured credential/account. Multiple local owners
can share a verified account association; the worker does not discover another
user's credentials. Account linking must verify ownership before saving the
association. Core applies the current `packages/database/drizzle/bootstrap`
migrations before starting jobs; no Supabase RPC or external cron service is
required.

The planner retains the SDK resource coverage: account profile, connections,
consents, financial accounts, balances, details, transactions, holdings, trades,
API-key metadata, categories, rules, destinations and nested resources, sync
definitions/history, events/details, discovered hosted links and institution
directories. Provider retention, entitlements, scope and enumeration limits still
apply. Institution-directory omissions are not evidence of deletion.

Bank transaction scans use 2,554 elapsed days to stay within the upstream history
limit, including leap years. Truncated transaction windows split recursively;
an unsplittable window fails instead of accepting incomplete data. Every page
is checkpointed and batches are bounded to 500 records/discovered jobs.

## Persistence and recovery

Sanitized payloads retain provider fields while recursively removing credential
fields, including embedded events. Typed cache tables preserve ownership and
parent relationships. Backend reads must authorize the local owner, filter by
their association and exclude tombstones; possession of an association ID is
not authorization.

Successful pages become visible incrementally. Only a completed kind/scope can
tombstone missing rows. Failed or skipped work retains the previous cache.
Late categories and institutions resolve without invented parent records.
Database-clock leases and task revisions fence stale workers; ambiguous database
responses stop the invocation so the next run reloads durable state.
Newly planned tasks use SHA-512 identities. During an upgrade, rediscovery of
the same request in an active cycle keeps its existing task and checkpoint.

Runs are bounded to 240 seconds. Cancellation reaches upstream requests and
pacing waits. An HTTP 429 saves Redbark's retry deadline in PostgreSQL and
defers reads that share the affected credential and rate tier. An account-specific
limit defers only the affected account's reads. Other eligible work continues.
Deferred reads keep their page cursor and retry budget. If the account profile
is throttled, the next eligible drain resumes any pending hourly discovery.
SDK retries remain disabled. Authentication failures stop a run;
unsupported resources and missing permissions skip their affected tasks.
A long cycle resumes rather than accumulating hourly duplicates, so the hourly
schedule is not a freshness guarantee.

Job history shows how many pages completed and how many tasks are deferred.
`stash.redbark_consumer_health` shows each cycle's pending work and per-task
retry time. Provider cooldowns apply in addition to those times. Inspect
`stash.redbark_request_gate.retry_at` with its operation, scope and request ID
for the provider deadline. After an outage, run Bank queue to resume checkpoints. Do not reset
cursors while a lease is held or delete cached financial data to force a refresh.
Persisted job results contain only aggregate counts and safe error codes.

## Validation

Run `pnpm --filter server test`, `pnpm --filter server typecheck` and
`pnpm --filter @repo/redbark test`. Preserved consumer tests live under
`tests/jobs/domain/redbark`; current queue persistence tests live under
`packages/database/tests`. Provider tests use fixtures and do not contact a live
account. A credentialed import is a separate operational check.
