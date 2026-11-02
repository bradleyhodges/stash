# API retirement inventory

Inventory and retirement completed 2026-10-30, with the remaining merchant-logo
assertions preserved in the web test suite. The parent task verified the combined
Docker image and disposable two-container smoke, including native encrypted
backup and restart persistence, before authorizing removal. Independent review
also identified and verified a fix for combined Next readiness.

## Runtime coverage

The 67 retired tracked files under `apps/api` had no runtime importers outside that app.
The seven entries in its `vercel.json` match the schedules in
`apps/server/src/jobs/domain.ts`, including UTC timing, shared Redbark ownership,
and the snapshot/drain distinction. The unscheduled real-estate endpoint calls
the same wealth snapshot function and is intentionally folded into wealth.

Redbark and merchant domain modules now live under `apps/server/src/jobs`.
GoldAPI has an internal adapter and retained provider implementation. Wealth,
Stripe and notifications continue to use their package runners. Market and
backup jobs are registered by core service composition. HTTP cron authentication
and the separate cron process are superseded by durable scheduling and signed
administrator commands; their routes must not be recreated in core.

`apps/server/scripts/enrich-merchants.mjs` preserves the operator command's
filters, rounds, concurrency, preparation and paid request caps. It loads the
database workspace environment. The old vehicle image prompt has no tracked
consumer. The API landing page, icons, Next instrumentation and build files are
specific to the retired app.

## Test and documentation disposition

- All retained Redbark, merchant, metals, Stripe and wealth business cases are
  present in the core domain suites. Adapter/configuration, registry, scheduler
  and administrator tests replace the old bearer-authenticated HTTP tests.
  The 134 domain tests passed during this inventory.
- The existing web merchant-logo tests covered authorization and revocation.
  The remaining byte round-trip, response headers, conditional response,
  malformed identifier and corrupt stored-byte assertions were added there;
  all four tests pass.
- The three API SQL fixtures target obsolete `public` tables, Supabase roles
  and RPC functions. Retire them instead of presenting them as current-schema
  verification. Current queue and merchant integration coverage lives in
  `packages/database/tests`, with compiled runner integration under core.
- Redbark, merchant and metals domain/operator guidance now lives under the
  corresponding core job directories, with obsolete Vercel, Supabase,
  credential and HTTP deployment instructions replaced by the current runtime.

## Retirement edits and follow-up

The owned retirement changes are complete:

1. Removed only Git-tracked API files. The ignored API `.env` file remained
   byte-identical; local dependencies/build files were not recursively deleted.
2. Removed `docker/api-supervisor.mjs` and `docker/package-cron.mjs`. The parent
   Docker commit owns deletion of their obsolete tests while retaining the
   current combined health test, plus Docker configuration and deployment docs.
3. Replaced the API Knip entry with explicit core runtime/build/operator/test
   entries, updated `docs/knip.md` and removed the API image-optimizer scope.
   The browser notification service-worker entry remains.
4. Updated core/database README commands, the historical Redbark implementation
   note, security inventory and Stripe guide. The parent owns root README and
   self-hosting instructions. Historical checkpoint references remain intentional.
5. Removed unused `NEXT_PUBLIC_API_URL` and web `SECRET_HEALTHCHECK_AUTH_KEY`
   declarations. The parent Docker example no longer requires cron/health
   secrets. Actual health endpoints do not consume those secrets.

The concurrent `pnpm-lock.yaml` and `turbo.json` edits were left untouched. Their
owners should remove the obsolete API workspace importer and health-secret
pass-through entry when reconciling those files, then validate frozen installation
and the final combined image. Those leftovers are not runtime consumers.

Validation includes 134 core domain tests, four web logo tests, two image-tool
tests, web/core typechecks, the combined health regression and scoped Biome.
Scoped Knip loads with an inert database URL and reports existing unused
dependency/export findings; it is not a clean repository-wide audit.
