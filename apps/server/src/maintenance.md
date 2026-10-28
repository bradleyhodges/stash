# Consistent application snapshots

`buildServer()` returns `maintenance` and `ready()`. Use `ready()` for external service health; database lifecycle readiness alone does not include manual maintenance. The maintenance state is independent of the connectivity/migration loop, so a successful health probe cannot clear it.

The backup adapter calls:

```ts
app.maintenance.snapshot(
    async (captureSignal) => {
        await dump(captureSignal);
        await captureFiles(captureSignal);
    },
    signal,
    { excludeRunId: backupRunId },
);
```

Both database and file operations must use `captureSignal`, await their actual work and settle after cancellation. The controller does not race an unfinished capture promise against a timer: that could resume writers while files were still being copied. Drain has a 30-second deadline; capture receives cancellation after 15 minutes. Recovery has a separate 60-second deadline, allowing a pending pause request to finish before restart. The supervisor's 20-minute snapshot lease stops the whole unit if core can no longer recover; it never resumes writers behind an unfinished capture.

Snapshots run as queued jobs. Supply their actual run ID so scheduler pause can exclude the current backup while waiting for all other active work. A snapshot must not run inside a tracked HTTP mutation handler, which would wait for itself. HTTP commands enqueue work and return its progress identifier.

## Barrier sequence

1. Block new dynamic web requests and core mutations immediately.
2. Pause new job claims, finish any in-flight claim, and drain other active work. Existing leases continue renewing, including the backup's lease. Pause/drain the migration initializer separately.
3. Drain proxied HTTP requests and actual core handler promises. Client socket closure is not treated as handler completion. Core routes are wrapped automatically; internal work outside a route can use `maintenance.trackOperation(async () => ...)`.
4. Ask the supervisor over private Node IPC to stop Next. It signals the Linux process group, waits for the process and live descendants to exit, and only then acknowledges `paused`.
5. Terminate and wait for PostgreSQL sessions with this supervisor's exact random Next application tag. A PostgreSQL statement may outlive a disconnected Node client, so process exit alone is insufficient. The barrier never terminates a whole database role or untagged sessions.
6. Run database dump and file capture. On completion, failure or cancellation, restart Next and confirm its loopback port is listening before releasing jobs and the admission gate.

If restart fails, the gate stays closed and the supervisor fails the process unit for container restart. During application shutdown the capture is cancelled and drained; Next is not restarted merely to stop it again. The supervisor retains its core-first shutdown ordering and fatal handling for unexpected child exits.

## Public behavior

`/_core/health/live` remains available. Readiness returns 503 while maintenance is active. `GET /_core/maintenance/status` returns only the maintenance flag and phase. Dynamic pages receive a small maintenance document; API mutations receive safe JSON 503 responses. The entire core prefix remains reserved.

Existing `/_next/static/*` files and `favicon.ico` can be served directly while Next is stopped. Roots default to `apps/web/.next/static` and `apps/web/public` relative to the container working directory; callers running elsewhere can supply absolute `staticRoots` to `buildServer`. Canonical paths are constrained to their public asset root. No application source or arbitrary file path is exposed.

Signed administrator progress reads can opt in with route `config: { maintenanceRead: true }`. This applies only to GET/HEAD and requires a genuinely read-only handler. Jobs history is already permitted. Mutating commands, Pro activation, setup writes and settings changes remain blocked. All service work must remain awaited; fire-and-forget writes are outside the supported route contract.

## Supervisor and database identity

`docker/core-supervisor.mjs` gives only core an IPC channel and `STASH_SUPERVISED=1`. It generates a fresh `stash-web-<uuid>` session tag per process unit, supplies it to Next as `STASH_DATABASE_APPLICATION_NAME`, and to core as `STASH_WEB_DATABASE_APPLICATION_NAME`. These are internal supervisor values, not user-facing secrets or HTTP parameters. Core receives its own distinct application name.

`connectionSettings()` applies the explicit application name to postgres-js sessions. When an explicit name is supplied, URL `application_name` and `options` parameters are rejected because they can override session identity. Other existing connection/TLS settings retain their behavior. The database role needs permission to terminate its own tagged Next sessions; permission failure or a timeout fails the snapshot before capture.

IPC accepts only bounded version-1 pause/resume messages and matching acknowledgments. There is no HTTP process-control endpoint, arbitrary command, executable path or signal parameter. External Next development servers and non-Linux supervisors do not support this guarantee and return `unsupported` before maintenance starts.

This coordinates writers owned by this application unit. Independent applications, direct database clients or another container writing the same storage tree are not covered and must not share its mutable instance data directory.

## Verification

- Core barrier, aborted-handler, scheduler, initializer, IPC and proxy tests run with the server test command.
- `tests/maintenance-database.integration.ts` creates a temporary database, proves a tagged pending write is terminated and an unrelated session survives, then removes the database. It also checks the bounded PostgreSQL version provider used by Pro metadata.
- `docker/maintenance-supervisor.test.mjs` runs real Linux subprocesses and a descendant writer. Cases cover normal pause/resume, cancellation while pausing, forced termination, shutdown while paused, failed restart and expired snapshot lease.
- On Windows, Linux tests can run using `node:24-bookworm-slim` with the `docker` directory mounted read-only and Docker `--init`. They do not require a built Next app or access live user data.
