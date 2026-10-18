# Application logs

The web server writes structured Winston events to stdout and, when enabled,
`application.log`. **Settings → Application logs** tails that file through an
administrator-only endpoint. It does not query or write application logs in the
database. Existing settings audit and notification delivery records are separate.

Only known event names and operational fields are recorded. Do not add request
bodies, URLs, SQL messages, raw exceptions, credentials, account identifiers or
financial values to the logging contract. The browser reader also validates this
contract before returning any file content.

## Ubuntu and Docker

Mount a persistent host folder at `/logs` in the web container. The directory must
be writable by the UID/GID running the Node server; provision that ownership on
the host before starting the container. Files are created with mode `0600`, and
directories created by the logger use `0700`. Follow the existing container UID
instead of running the application as root to gain write access.

Use **one Node writer per log directory**. Multiple web replicas need separate
volumes or subdirectories, and the Settings viewer shows the files on the web
instance serving its request. Use sticky routing for a consistent tail in a
replicated deployment. A separate API/scheduler process must not share the web
writer's directory: use `/logs/api` if that process is later instrumented.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `STASH_LOG_DIR` | `/logs` on Linux; `.cache/logs` under the working directory on Windows | Persistent log directory; restart after changing it |
| `STASH_LOG_FILE` | `true`, except on Vercel | Set `false` for stdout only; explicitly enable only where persistent storage is available |
| `STASH_LOG_LEVEL` | `info` | `error`, `warn`, `info` or `debug` |
| `STASH_LOG_MAX_BYTES` | `10485760` (10 MiB) | Rotate at this size; allowed range 64 KiB–100 MiB |
| `STASH_LOG_MAX_FILES` | `5` | Total retained files, including the active file; allowed range 2–20 |

Default retention is approximately 50 MiB per writer. A file can exceed its size
threshold by one bounded record. Rotated files are `application1.log`,
`application2.log`, and so on. The oldest file expires automatically. Configuration
outside the documented limits falls back to the defaults.

The log viewer checks the signed-in user's current administrator role on every
request. It reads at most 64 KiB / 100 entries per response and retains at most 500
entries in the browser. It follows rotation, resets when its cursor has expired,
pauses in a hidden tab, cancels on unmount, and retries interrupted requests with a
bounded delay. It never accepts a filename from a browser request.

If storage becomes unavailable, Winston keeps stdout active and emits
`logs.unavailable` to stderr. The viewer reports storage unavailable. Correct the
mount/permissions and restart the server to re-enable a failed file transport.
On Vercel, stdout-only logging is the default and the file viewer reports that
persistent log storage is unavailable.
