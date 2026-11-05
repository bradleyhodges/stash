# Application logs

The web server writes structured Winston events to stdout and, when enabled,
`application.log`. Core writes job, service, property, backup and notification
events to a separate `core.log` stream.
**Settings → Application logs** merges both streams through an
administrator-only endpoint. It does not query or write application logs in the
database. Existing settings audit and notification delivery records are separate.

Each record has a known event name plus `details` that locate the failure:

- `operation`, `method`, `status`, `path`, `route`, `routeType` and `source`.
- `error`: name, message, `code`, the source-mapped `stack`, the `cause` chain,
  aggregated `errors`, and for PostgreSQL/Drizzle errors the failing `query`,
  its `parameters` and the server's `detail`, `hint`, `position`, `where`,
  `schema`, `table`, `column`, `constraint` and `routine`.
- `context`: relevant entity, user, job and run identifiers; the failing stage;
  retry timing; and any recovery or fallback action. Supply only the inputs
  needed to diagnose the operation, never entire requests or provider bodies.

Report a failure with the caught error, for example
`reportWealthFailure("command", error, { userId, command })`, or pass
`safeErrorDetails(error)` to `applicationLogger()`. Never discard the error.

The log contract redacts values under credential-shaped keys (passwords, tokens,
secrets, API keys, cookies, authorisation headers, card numbers), connection
string credentials, bearer/basic tokens, JWTs, credential query parameters and
Discord webhook secrets. Strings, arrays and nesting are
bounded, and a record is capped at 48 KiB by dropping oversized context before
reducing error diagnostics. The reader applies the same contract before returning file content.
These details are visible only to administrators; API responses stay generic.

Production builds emit server source maps (`experimental.serverSourceMaps`) and
the container runs Node with `--enable-source-maps`, so stack frames name source
files and lines rather than compiled chunks.

## Ubuntu and Docker

Mount a persistent host folder at `/logs` in the web container. The directory must
be writable by the UID/GID running the Node server; provision that ownership on
the host before starting the container. Files are created with mode `0600`, and
directories created by the logger use `0700`. Follow the existing container UID
instead of running the application as root to gain write access.

Use **one Node writer per named log stream**. Core owns `core.log` and its
rotations; web owns `application.log` and its rotations. They share one configured
root without sharing a writable file. Multiple web replicas need separate
volumes or subdirectories, and the Settings viewer shows the files on the web
instance serving its request. Use sticky routing for a consistent tail in a
replicated deployment. The production supervisor resolves `STASH_LOG_DIR` once
before launching either child. The development supervisor resolves it relative
to `apps/web` (default `.cache/logs`) so different process working directories
cannot split the writer and viewer roots.

Property events use `property.failed`. Their administrator diagnostics retain
actual local errors, stacks and causes alongside property identifiers, hosted
operation/stage/reason/status and the upstream request ID when available. Do not
replace a useful cause with the public error code. Expected missing data, FX gaps
and subscription rejection are warnings; infrastructure failures are errors.
Typing/shutdown cancellation is quiet. Raw upstream bodies, credential-bearing
URLs and secrets are never diagnostic context.

Core job reports use `jobs.failed`; service and lifecycle failures use
`service.failed`. Backup and delivery failures use `backup.failed` and
`notification.failed`. These fixed labels identify the subsystem; `details.error`
and `details.context` must explain what failed and what the runtime will do next.
Public API responses and durable job summaries keep their safe existing codes.
Failures contained within a batch must be logged before continuing: an aggregate
failure count cannot recover an exception that has already been discarded.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `STASH_LOG_DIR` | `/logs` on Linux; `.cache/logs` under the working directory on Windows | Persistent log directory; restart after changing it |
| `STASH_LOG_FILE` | `true`, except on Vercel | Set `false` for stdout only; explicitly enable only where persistent storage is available |
| `STASH_LOG_LEVEL` | `info` | `error`, `warn`, `info` or `debug` |
| `STASH_LOG_MAX_BYTES` | `10485760` (10 MiB) | Rotate at this size; allowed range 64 KiB–100 MiB |
| `STASH_LOG_MAX_FILES` | `5` | Total retained files, including the active file; allowed range 2–20 |

Default retention is approximately 50 MiB per writer. A file can exceed its size
threshold by one bounded record. Rotated files are `application1.log`,
`application2.log` and `core1.log`, `core2.log`, and so on. The oldest file in each
stream expires automatically. Configuration
outside the documented limits falls back to the defaults.

The log viewer checks the signed-in user's current administrator role on every
request. It reads at most 256 KiB / 100 entries total per response and retains at most 500
entries in the browser. It follows rotation, resets when its cursor has expired,
pauses in a hidden tab, cancels on unmount, and retries interrupted requests with a
bounded delay. Each stream has its own opaque cursor and a fair share of the page
budget when both are present. Old single-stream cursors remain valid. If either
cursor expires, both snapshots refresh together before the viewer resets its
cache. It never accepts a filename from a browser request.

If storage becomes unavailable, Winston keeps stdout active and emits
`logs.unavailable` with the original sanitized filesystem error to stderr. The
viewer reports storage unavailable. Correct the
mount/permissions and restart the server to re-enable a failed file transport.
On Vercel, stdout-only logging is the default and the file viewer reports that
persistent log storage is unavailable.
