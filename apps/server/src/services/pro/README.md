# Instance Pro service

`createProService` is the instance-side implementation of version 1 in `workers/pro-services/README.md`. It has no database imports and does not depend on that separate private repository at build or runtime.

## Runtime integration

Create one service with an absolute persistent `dataDirectory`, normally `/data/application`. Supply `metadata(signal)` from `createMetadataProvider`: source version and commit must come from the build manifest, and PostgreSQL version must come from a real database probe. OS platform/release are collected locally; an explicit Docker flag can override `/.dockerenv` detection. Supply `health(signal)` from core/service readiness, returning only a boolean.

Pass the configured DNS-aware HTTP transport as `fetch`. Remote archive transfers require this explicit adapter; they fail with `service_unconfigured` if it is absent. The same transport is used for Pro requests and signed Storage transfers.

Production composition supplies a dedicated `createProNetwork` transport. It reads only the ten nonsecret instance network columns, validates them with the shared network policy, and persists the database values atomically to `pro-network/policy.json` under the application directory. Current `STASH_` overrides are applied on each use, including explicit `false`, `0` and cleared strings; overrides are not baked into the saved database policy. Live changes take effect on the next operation. On database availability errors or a one-second configuration-read timeout, an existing valid snapshot remains usable, including after process restart. Missing, malformed or incompatible snapshots, invalid live settings and invalid overrides fail closed without selecting another DNS policy. Reads are coalesced, so a timed-out database read cannot accumulate a new query for every request.

The production `pro.pause()` additionally drains this transport's policy writers after draining Pro work. A late read may finish in the database, but its abandoned result cannot mutate the snapshot or start an HTTP call. Shutdown also closes the dedicated DNS and connection pools. This fallback is limited to Pro; other configured network callers keep their existing behavior.

Create one `createProMonitor(service)` and explicitly call `start()`. It runs a heartbeat immediately and at fixed minute boundaries, and entitlement checks immediately and hourly, independently of database-backed jobs. A failed or timed-out health probe sends `healthy: false` while the process can still reach the heartbeat service. Checks never overlap, missed slots do not produce a catch-up burst, and a safe `getState()` snapshot exposes the last issue and successful checks. `stop()` drains the current tick and permits restart; `close()` permanently stops it. `createProJobs` remains available for older integrations, but do not register those automatic jobs together with the monitor.

For snapshot maintenance, first pause/drain background work and `monitor.pause({ signal })`, then acquire `service.pause({ signal })`. Both return an idempotent release function; release the service before resuming the monitor. Monitor pause only drains monitor ticks and does **not** call service pause. Service pause cancels/drains ongoing mutations and transfers and rejects new ones with `busy`; `getStatus()` remains readable. Start remote upload after the snapshot barrier has been released. During shutdown close the monitor, then close the service. External metadata, notification, health and HTTP adapters receive cancellation and have bounded waits. No top-level work, timer or database connection starts on import.

`activate(productKey, signal?, { replacePending? })` normalizes the key and saves the identity, random credential and independent random retry proof before any activation request. A retry using the same key reuses them, including after a lost response or process restart. A different pending activation requires explicit `replacePending: true`; an administrator flow must explain that abandoning an accepted activation may require revoking/reissuing its product key. Replacement preserves the old confirmed identity until the replacement is confirmed. Stash stores a SHA-512 key identifier and upgrades an earlier SHA-256 identifier the next time the matching product key is submitted. An hourly entitlement check can recover an accepted activation whose response was lost using the saved pending credential.

`getStatus()` is the public administrator DTO: state, confirmed feature names, instance ID, subscription status, timestamps and a safe issue code. It exposes no product key, fingerprint, credential or retry proof. Confirmed entitlements survive transient failures, explicit remote license problems and restarts. Remote APIs still authorize each request. The UI should display the issue and last confirmation time without silently removing locally confirmed features.

Supply `reportIssue(issue, signal)` to durably enqueue an administrator notification. It receives only a static code, retryability and the incident's first observed timestamp. Deduplicate using code and timestamp; a crash between enqueue and acknowledgment can repeat delivery. Failed delivery remains pending and retries on subsequent unsuccessful checks. The issue itself is persisted before notification delivery, so status remains available during a notification outage.

`fx(from, to)`, `crypto(symbol)` and `metal(symbol)` return validated, lossless DTOs. FX has USD base, inclusive real calendar dates, at most 366 dates, and preserves null rates. Crypto supports BTC/ETH, USD per coin; metals support XAU/XAG/XPT/XPD, USD per troy ounce. Copper is unsupported. Timestamps retain the provider observation time; no currency conversion or freshness inference happens here. Provider adapters should retain stored observations when requests fail and respect `ProError.retryAfterMs` before retrying. There is no automatic provider fallback that would conceal a license problem.

## Durable identity and file handling

Stash seals `pro/state.json` with ChaCha20-Poly1305 under a key derived from `STASH_ENCRYPTION_KEY`. The file holds the versioned identity, pending and confirmed credentials, confirmed entitlement, issue notification state and retry deadlines. Existing plaintext state is sealed during the next operation that takes the state writer lock, with the same identity and credentials. Keep the instance encryption key when moving the application directory to another host.

Fingerprint version 1 hashes a random persistent installation ID with an optional stable mounted host UUID/machine ID. It is generated once, then loaded from disk. MAC addresses, hostname, CPU details and container-local machine IDs do not participate. The old setup fingerprint helper is not used by this service. This is an installation identity and sharing deterrent, not hardware attestation.

State writes use an exclusive temporary file, file sync, atomic rename and directory sync on POSIX. The directory uses mode 0700 and state files 0600. The application data root must have suitable owner-only ACLs on Windows, where POSIX modes do not provide equivalent access control. Symlinked state files and directories, oversized state and invalid state fail closed without generating a replacement identity. Core excludes `pro/` from its backup archives and preserves the target installation's `pro/` directory during restore. Transfer this directory and the instance encryption key separately when moving an installation, and keep its owner-only access restrictions.

`proper-lockfile` serializes mutations across processes using atomic filesystem locks. Its 10-second lock heartbeat and 60-second stale timeout permit crash recovery without replacing live credentials. A competing call receives `busy`; it does not wait indefinitely. Compromised locks abort requests and prevent further writes. The same persistent directory must not be shared between separate licensed installations.

Activation and entitlement failures use persisted Retry-After deadlines with bounded jitter. Heartbeat Retry-After has a separate persisted deadline. All HTTP destinations are fixed HTTPS origins, redirects are rejected, responses are uncached and bounded to 1 MiB, and the full request/response has a default ten-second deadline. Errors have allowlisted codes and static messages; remote text and exception details are never surfaced or logged.

## Remote archives

`uploadBackup(record, absolutePath, signal?)` accepts the local backup controller's encrypted `BackupRecord`. The archive must be a regular file, at most 512 MiB, with the exact captured size and matching checksum. New ML-KEM-1024 and ChaCha20-Poly1305 backups use SHA-512. Legacy AES-256-GCM metadata retains its SHA-256 checksum for compatible uploads and downloads. The checksum covers the complete archive. No recovery key is uploaded.

Before reserving remotely, the service durably records a random request UUID and capture metadata in `pro/remote/upload.json`. A process restart or lost reserve/upload response reuses that UUID and probes completion before repeating the immutable upload. The journal contains no credential, signed URL or token. A separate cross-process lock protects it; a conflicting in-flight local archive returns `backup_conflict`. Retry deadlines persist across restarts. The backend allows six new reservations per user per day and one in-flight reservation; abandoned uploads expire after 24 hours. Retry the same local record to recover an interrupted operation.

After a different instance identity has been successfully confirmed, its next upload atomically replaces the prior identity's local journal, including any stale retry deadline. It never replays the previous identity's request under new credentials or deletes its remote backup. The backend independently expires and cleans the abandoned reservation; its per-user pending-reservation limit can still defer a new reservation until that cleanup occurs.

The transport calls authenticated `POST /v1/backups/reserve`, streams the archive directly to the returned signed PUT, then calls authenticated `POST /v1/backups/<id>/complete` and polls `GET /v1/backups/<id>` at least five seconds apart. A `202 verifying` acknowledgment is not success: this method resolves only after the worker confirms verification and atomically replaces the user's current backup. Failure leaves the previous remote backup intact. This current-backup limit is per user, even if the user has multiple subscriptions or licensed instances.

Signed capabilities must have the exact observed backend origin `https://povjzlybledcbjhiqwup.supabase.co`, the expected `stash_backup/pro-v1/<id>.stash` path, a single token query, and a bounded future expiry. Redirects are rejected. Pro credentials and fingerprint headers are sent only to the fixed Pro endpoints, never to Storage. File streams use bounded chunks and validate size/hash while transferring; incomplete downloads are removed. Responses, including error responses, are bounded and never exposed as raw provider text.

Download reads observe both the transfer deadline and pipeline cancellation. Provider cancellation is requested but its acknowledgment is not required to drain the local file pipeline, close the file and remove a partial archive. An uncooperative provider may retain its own pending cleanup promise; it has no remaining path to write to the local file.

`getRemoteBackup(signal?)` returns current validated metadata or null. `downloadRemote(destination, signal?)` obtains current metadata and a fresh authenticated 60-second download grant, then checks that both refer to the same backup. Pass an absolute path to publish a private file after its size and checksum are verified, without overwriting an existing destination. Alternatively, pass a callback that consumes the archive stream and receives the expected metadata and cancellation signal. The download resolves with metadata once the stream is verified. The backup controller handles restore validation, recovery keys and database replacement.

Every reserve, complete, poll, current and grant request rechecks authorization remotely. Cached local features remain available on failure. `backupTransferTimeoutMs` defaults to two minutes per upload/download and `backupCompletionTimeoutMs` defaults to ten minutes for the upload/completion workflow; each is bounded to 30 minutes. Normal JSON requests retain the ten-second deadline. `backupPollWait` and the monitor scheduler are injectable test clocks, not production interval controls.

## Heartbeat contract for Stage 06

This matches the reviewed worker source; no deployment or live migration is implied.

`POST https://heartbeat.usestash.net/v1/heartbeat`, with `Content-Type: application/json`, `Authorization: Bearer <credential>`, `X-Stash-Fingerprint: <fingerprint>` and `X-Stash-Fingerprint-Version: 1`:

```json
{ "apiVersion": "1", "healthy": true }
```

Success is HTTP 200 with `Cache-Control: no-store`:

```json
{ "apiVersion": "1", "receivedAt": "2026-10-28T00:00:00Z" }
```

Both bodies reject unknown properties. `receivedAt` is an ISO timestamp with timezone, assigned by the worker. Authentication/error envelopes match the reviewed Pro worker contract. The client supplies no instance selector, hostname, IP address or financial data. The worker derives identity from authentication and uses its receipt time for monitoring.

## Validation

From `apps/server`, run `pnpm exec tsx --conditions=react-server --experimental-test-module-mocks --test tests/pro/*.test.ts`, `pnpm typecheck` and `pnpm build`. Tests use synthetic identities and controlled transports, including real HTTP streaming, stalled/cancel-ignoring transfers, interrupted reservation/upload recovery, checksum mismatch, signed-URL rejection, quota bounds, revocation, maintenance barriers, fixed monitoring schedules and a killed child process. The fixtures run without a real subscription or a production Pro endpoint.
