# Combined container runtime

Implemented and independently reviewed on 2026-10-30. This completes the container packaging slice, not the entire October goal.

## Packaging and deployment

- Dockerfile builds one Node 24/Next 16/core image. Core's entire compiled dist (including unchanged migration SQL/companions) and portable production dependency graph are shipped alongside Next standalone output. Native PostgreSQL 18 client tools come from the official signed PGDG repository.
- Core owns public 6350; Next remains loopback 6351. The existing private-IPC supervisor owns graceful shutdown, backup pause/resume, descendant termination and failure of either child. Runtime UID/GID is 1000, with all persistent data under `/data`.
- `docker-compose.yaml` replaces the old `compose.yaml` topology with app plus PostgreSQL only. Named volumes preserve `/data` and PostgreSQL 18's `/var/lib/postgresql`. Inline first-initialization SQL creates a separate restricted login; startup migrations and full backups use the owner URL. No runtime cron/migration/helper container is needed.
- Four independently generated hex secrets are required. Preserve existing secrets and volumes on upgrades. The supervisor excludes the owner URL and legacy migration encryption key from Next's environment. No real secret enters the image build.
- Build source commit metadata is required as APP_COMMIT. The image does not include `.git`, environment files, proprietary apps/pro or workers. The dependency installation creates an empty builder-only agent skill directory because pnpm 12 requires a target for already-approved dependency skills. Next builds directly because the separate image optimization hook requires Git; document running that hook in a checkout before packaging.
- Self-hosting instructions explain migration/adoption, named volumes versus bind ownership, first-run setup, jobs/backups, proxy configuration, logs, local builds and incomplete restore status. No image was published.

## Review fixes and validation

Independent Docker review found core readiness alone could mark the combined image healthy with Next unavailable. The container probe now requires core readiness JSON and an exact successful proxied Next `/health`, under one eight-second deadline. Pro health additionally probes the private web process with a three-second deadline and a two-byte response limit. Redirects, wrong bodies, cancellation, hung bodies and unavailable web fail closed. Next health uses the shared database adapter (including URL-file support) and logs only a fixed safe diagnostic.

Validation actually run:

- Docker production image build succeeded twice; Next compilation and strict TypeScript completed, followed by portable production dependency deployment.
- `node docker/smoke.mjs stash:october-platform` passed on the final health-fixed image. It created only randomly named containers/volumes and synthetic credentials, then checked native PostgreSQL 18 migrations, NOBYPASSRLS runtime permissions, non-root UID, real setup/auth routes and authentication boundaries.
- That same smoke queued an encrypted native backup through the actual core scheduler, maintenance barrier and Linux supervisor; it downloaded the archive and checked header, byte count and SHA256, verified Next resumed, restarted the container and checked preserved archive/database/credentials plus unchanged migration checksums.
- All generated smoke containers and volumes were removed. No application database or provider account was used.
- Linux Node 24 container: 18 supervisor/maintenance/health tests passed, including descendant process groups and all tests skipped on Windows.
- Local focused health tests passed, including real stalled-response cancellation; two Next health-route tests passed; server typecheck passed and scoped Biome found zero findings.

API retirement is a separate coherent commit by core_review, preserving unique remaining logo coverage and operator documentation. Subsequent notification/recovery changes need a final rebuilt-image smoke before the overall goal can be marked complete. Live workers, complete restore/promotion and final end-to-end review remain open.

