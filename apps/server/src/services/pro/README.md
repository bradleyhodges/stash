# Instance Pro service

`createProService` is the instance-side implementation of version 1 in `workers/pro-services/README.md`. It has no database imports and does not depend on that separate private repository at build or runtime.

## Runtime integration

Create one service with an absolute persistent `dataDirectory`, normally `/data/application`. Supply `metadata(signal)` from `createMetadataProvider`: source version and commit must come from the build manifest, and PostgreSQL version must come from a real database probe. OS platform/release are collected locally; an explicit Docker flag can override `/.dockerenv` detection. Supply `health(signal)` from core/service readiness, returning only a boolean.

Pass the service to `createProJobs` and register its definitions after migrations. They define hourly `pro-entitlements` and minute-by-minute `pro-heartbeat` jobs. Unactivated instances skip both. Drain the jobs, then call `service.close()` during shutdown. External metadata, notification, health and HTTP adapters receive cancellation and have bounded waits. No top-level work, timer or database connection starts on import.

`activate(productKey, signal?, { replacePending? })` normalizes the key and saves the identity, random credential and independent random retry proof before any activation request. A retry using the same key reuses them, including after a lost response or process restart. A different pending activation requires explicit `replacePending: true`; an administrator flow must explain that abandoning an accepted activation may require revoking/reissuing its product key. Replacement preserves the old confirmed identity until the replacement is confirmed. Product keys themselves are never persisted; only a SHA-256 key identifier is stored. An hourly entitlement check can recover an accepted activation whose response was lost using the saved pending credential.

`getStatus()` is the public administrator DTO: state, confirmed feature names, instance ID, subscription status, timestamps and a safe issue code. It exposes no product key, fingerprint, credential or retry proof. Confirmed entitlements survive transient failures, explicit remote license problems and restarts. Remote APIs still authorize each request. The UI should display the issue and last confirmation time without silently removing locally confirmed features.

Supply `reportIssue(issue, signal)` to durably enqueue an administrator notification. It receives only a static code, retryability and the incident's first observed timestamp. Deduplicate using code and timestamp; a crash between enqueue and acknowledgment can repeat delivery. Failed delivery remains pending and retries on subsequent unsuccessful checks. The issue itself is persisted before notification delivery, so status remains available during a notification outage.

`fx(from, to)`, `crypto(symbol)` and `metal(symbol)` return validated, lossless DTOs. FX has USD base, inclusive real calendar dates, at most 366 dates, and preserves null rates. Crypto supports BTC/ETH, USD per coin; metals support XAU/XAG/XPT/XPD, USD per troy ounce. Copper is unsupported. Timestamps retain the provider observation time; no currency conversion or freshness inference happens here. Provider adapters should retain stored observations when requests fail and respect `ProError.retryAfterMs` before retrying. There is no automatic provider fallback that would conceal a license problem.

## Durable identity and file handling

`pro/state.json` contains the versioned identity, pending and confirmed credentials, confirmed entitlement, issue notification state and retry deadlines. Fingerprint version 1 hashes a random persistent installation ID with an optional stable mounted host UUID/machine ID. It is generated once, then loaded from disk. MAC addresses, hostname, CPU details and container-local machine IDs do not participate. The old setup fingerprint helper is not used by this service. This is an installation identity and sharing deterrent, not hardware attestation.

State writes use an exclusive temporary file, file sync, atomic rename and directory sync on POSIX. The directory uses mode 0700 and state files 0600. The application data root must have suitable owner-only ACLs on Windows, where POSIX modes do not provide equivalent access control. Symlinked state files/directories, oversized or invalid state fail closed; the service never silently regenerates a corrupt saved identity. Include this private application directory in encrypted full backups and preserve its access restrictions on restore.

`proper-lockfile` serializes mutations across processes using atomic filesystem locks. Its 10-second lock heartbeat and 60-second stale timeout permit crash recovery without replacing live credentials. A competing call receives `busy`; it does not wait indefinitely. Compromised locks abort requests and prevent further writes. The same persistent directory must not be shared between separate licensed installations.

Activation and entitlement failures use persisted Retry-After deadlines with bounded jitter. Heartbeat Retry-After has a separate persisted deadline. All HTTP destinations are fixed HTTPS origins, redirects are rejected, responses are uncached and bounded to 1 MiB, and the full request/response has a default ten-second deadline. Errors have allowlisted codes and static messages; remote text and exception details are never surfaced or logged.

## Heartbeat contract agreed for Stage 06

This is the agreed client contract for the forthcoming worker; it does not claim that a heartbeat worker has been deployed.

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

From `apps/server`, run `pnpm exec tsx --conditions=react-server --test tests/pro/*.test.ts`, `pnpm typecheck` and `pnpm build`. Tests use synthetic identities and controlled transports, including a real stalled HTTP server and a killed child process. They do not activate a real subscription or access a production Pro endpoint.

Core registration, provider selection and administrator/setup UI are integration work owned by their respective stages. These modules expose the service and job interfaces without changing those entry points.
