# Internal jobs

`createDomainJobs()` preserves the seven former API cron schedules. The registry
passed to `createJobStore` and `createJobRuntime` is the allowlist. HTTP handlers
can save a command; they never invoke a runner.

## Registering a service job

Export a factory returning `JobDefinition[]` from the service and combine its
definitions with the domain jobs in `src/index.ts`. Each definition supplies:

- Stable `id`, user-facing `label` and `description`.
- Five-field `schedule`, IANA `timezone`, and optional `enabled` (default true).
- `group`, shared by jobs that cannot overlap, and `timeoutMs` (up to one day).
- `run({ signal, runId })`, returning a `JobResult` with an outcome and aggregate
  counters. The run ID is an ULID, not a domain-specific UUID lease owner.

Default schedules are inserted once. A deployment never overwrites saved edits.
Service handlers must honor cancellation, retain their own checkpoint/fencing
rules, and never return credentials, provider payloads, or free-form error text.
The scheduler stores only allowlisted bounded counters and fixed error codes.

## Commands and history

The shared core administrator boundary validates the existing encrypted session
cookie, current database role, configured origin and portal CSRF token. Writes
recheck the role while holding the same singleton lock as role revocation and
share the existing 30 mutations/minute audit limit.

- `GET /_core/admin/jobs?limit=25&cursor=<run-id>&jobId=<id>` returns schedules and
  descending history. Optional limit is 1–100; the cursor comes from the response.
- `POST /_core/admin/jobs/commands` accepts a strict JSON command of at most 16 KiB:
  `configure` (`jobId`, `version`, `enabled`, `schedule`, `timezone`), `run`
  (`jobId`, UUID `requestId`), or `cancel` (ULID `runId`, UUID `requestId`).

Run/cancel return 202 and a run ID. Reusing a request ID with the same command
returns the original run; reusing it for a different command returns 409. One
manual run may wait per job; another new request gets 409 while it is waiting.
Manual runs work when scheduling is disabled and still obey provider switches.
Disabling prevents new scheduled enqueues; queued and active runs retain their
own lifecycle and can be cancelled explicitly.

## Execution and shutdown

After migrations and while core is ready, the scheduler transactionally enqueues
due occurrences. Downtime coalesces to one pending scheduled run per job. A busy
group leaves its queue intact, including Redbark snapshots waiting behind drains.
Four groups can run concurrently. PostgreSQL time governs 60-second fenced leases,
renewed every 10 seconds. No database transaction spans provider calls.

Timeout/cancel/shutdown abort the runner cooperatively. Local group ownership and
lease renewal continue until the underlying promise settles, even if it ignores
the signal. Cancellation cannot undo committed writes or already sent messages.
An expired lease becomes `interrupted`; the scheduler never blindly replays it.
Domain queues determine how to resume checkpoints and uncertain side effects.

Outcomes distinguish completed, deferred, skipped, busy, partial, failed,
cancelled, timed out and interrupted. Nonzero failed/uncertain counts cannot be
reported as completed. Independent hourly pruning deletes terminal history
after 90 days (including command idempotency records) and audit entries after a
year, in bounded batches. Jobs drain before configured network/database pools
close; the core/supervisor shutdown deadline remains the final bound.
