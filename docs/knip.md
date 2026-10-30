# Unused code and dependency checks

Run these commands from the repository root:

```sh
pnpm knip
pnpm knip:production
pnpm knip:strict
```

The default scan includes application code, tests, build tools, and documentation tooling. Production mode follows runtime entry points without counting test usage as application usage. Strict production mode also checks that each workspace declares its own runtime dependencies, including type-only dependency placement. Findings cause a nonzero exit; these commands are audits, not automatic cleanup.

## Configuration decisions

- `knip.json` uses pnpm workspace discovery and Knip's Next.js plugins for routes, instrumentation, middleware, and configuration. Shared packages use Knip's default source patterns, including JavaScript and CSS, instead of TypeScript-only overrides.
- Entry exports are checked because these private packages are shipped as part of an application, except in `database`, `design-system`, `redbark`, and `txn-merchant`. All files in those four packages are excluded from export, exported-type, namespace/enum-member, and duplicate-export findings via `ignoreIssues`, in every scan mode. Their dependency and unused-file checks remain active. Framework exports recognized by plugins remain supported.
- Core's `src/index.ts`, the Docker supervisor, health check and database credential helper are explicit production entries. Core build/test scripts and domain integration tests are development entries. The browser notification service worker remains a production entry because it is registered by URL.
- Manual rate-history tools, Node tests, the React Doctor configuration, nested Vitest configurations, and the formatter's Prettier configuration are included in the development scan.
- The root source scope covers root configuration, scripts, Docker helpers and Turbo tooling. Local security-tool installations and agent scratch directories are outside that scope. The Git-ignored `apps/pro` directory is excluded explicitly because pnpm's workspace glob can discover it locally.
- Documentation tooling is excluded only in production mode. Production scans can report standalone test helpers and package generation scripts as unused because development entry points are disabled; compare with the default scan before deleting them.

## Self-hosted containers

Knip is a development dependency and should run during development or in a build/check stage. It is not needed in the final runtime image. Keep both the default and production checks: production mode does not validate build-time dependencies.

The combined application image runs core and Next.js beneath `docker/core-supervisor.mjs`. When adding a custom server, migration runner, health-check script, or container startup script, register each JavaScript/TypeScript runtime entry in its owning workspace with a trailing `!`. Shell scripts and Docker `CMD`/`ENTRYPOINT` commands need manual review; do not assume Knip discovers their targets.

Knip does not verify image contents, native modules, standalone Next.js output, runtime assets, SQL migrations, or successful container startup. Validate those with an actual container build and smoke test when packaging is implemented. Do not use `--fix` to prune dependencies solely from this report.

## Existing findings

The repository still has unused-code and dependency findings; this configuration does not hide them to produce a passing audit. In particular, `packages/setup/package.json` exports `./index.ts`, but that file is absent. This remains a manifest warning for a separate package-contract fix.

For a focused scan, use `pnpm knip --workspace apps/server` (or another workspace path). Review configuration hints before acting on unused-code findings.
