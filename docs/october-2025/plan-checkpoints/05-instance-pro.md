# Instance Pro service

The source in apps/server/src/services/pro and its tests is implemented and independently reviewed. It stores a stable version-1 fingerprint, installation identity, separate random credential and activation proof before network I/O under the absolute application-state root (normally /data/application/pro). Atomic private state and cross-process locks preserve activation retries/restarts. Stored confirmed entitlements survive connectivity and explicit licensing failures; safe issue reports are persisted and retried rather than silently disabling local features.

Typed market clients preserve the worker decimal/currency/unit/date contracts. Metadata comes from actual OS/Docker and injected build/PostgreSQL providers. Hourly entitlement and minutely heartbeat JobDefinitions are exported. Exact heartbeat contract is documented in src/services/pro/README.md and agreed with the stage 06 worker implementer. No worker deployment is claimed.

Review found explicit replacement with an already confirmed key left an abandoned pending identity. Fixed before network I/O; the regression verifies durable state, restart and subsequent entitlement check use the confirmed credentials. Final targeted review approved all 19 Pro tests, including child-process persistence/locking and standalone bundled native-Node activation/reload. Typecheck, build and scoped Biome passed.

Not yet integrated: register the service/jobs in core, bind configuredFetch, source/PostgreSQL metadata and actual service health, durably enqueue safe administrator issue notifications, expose authorized activation/status settings routes, select Pro data providers and remove the UI's saved-key-only badge logic. Remote backup transport awaits stage 06 worker contract/implementation. Preserve environment override behavior when connecting existing saved product-key configuration.

Latest combined server unit run after jobs, Pro, and initial local backup controller: 225 passed, one Windows-only symlink test skipped, zero failures. Tests including the skipped symlink case also have a separate Linux archive run recorded in 03-backups.md.
