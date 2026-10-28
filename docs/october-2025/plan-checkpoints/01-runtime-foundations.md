# Runtime foundation progress - 2026-10-28

## Commits already landed

- `a398efc` - `fix(packages/network): adapt native fetch to Undici 8`. The old dispatcher failed five of nine native-fetch client tests. The fix uses Undici's public v1/v2 adapter and preserves handler receivers, stream completion, cancellation and accounting. No dependencies added.
- `fdad3e5` - `fix(packages/design-system): restore autocomplete scroll features`. Imports the existing DocumentScrollArea wrapper that implements the props already used; no visual redesign.
- `20658fa` - `feat(apps/server): establish resilient core runtime and Next proxy`. Buildable Node Fastify runtime, reserved namespace, raw Next proxy, minimal health/setup status, existing automatic migrations, recovery, bounded shutdown, injectable test seams and packaging docs.

## Independently repeated validation

- `pnpm --filter @repo/network test`: 28 passed.
- `pnpm --filter web typecheck`: passed after compatibility repairs.
- `pnpm --filter server test`: 17 passed before the additional encoded-path regression below.
- `pnpm --filter server typecheck`: passed.
- `pnpm --filter server test:runtime`: passed (includes build).
- `pnpm --filter server test:integration`: passed (built entry point bootstraps a new isolated database, migrations recorded, setup admin status verified, database removed).
- Core implementer reports scoped Biome clean and existing scroll-area component tests 2/2 passed.

## Supervisor slice

`docker/core-supervisor.mjs` runs core with the react-server condition and Next without it, sharing the container but using separate public/loopback listeners. It drains core before stopping the Next upstream, handles unexpected exits/spawn failure, tracks requested termination per child, and forces remaining children down after 25 seconds. It does not expose migration-only URL credentials to Next. Root Node minimum now matches the installed Undici requirement (22.19); validation used Node 24.22.

Spec and quality reviews approved after fixing an unexpected Next exit during core drain and adding independently bounded subprocess fixtures.

- `node --test docker/core-supervisor.test.mjs`: 9 passed, one POSIX-only test skipped on Windows.
- Docker Node 24 Linux run of the same suite: 10 passed, including real child failure and ordered POSIX drain.
- Scoped Biome formatting/check: passed.

This slice is not wired into Dockerfile/Compose yet. Those still need the complete job/service build before replacing the old API deployment. Core readiness currently covers PostgreSQL/migrations; combined Next readiness is an explicit integration-stage task.

## Review in progress

Core spec reviewer found an encoded-delimiter path classification bypass: `/_next/static/foo%23/../../../api/transactions` (also `%3f`) could reach Next during maintenance because decoding preceded URL normalization. The same construction can target the reserved core namespace. The core implementer is adding real HTTP regression tests and a normalization fix. Do not mark stage 01 fully reviewed until that repair and spec/quality re-review pass.

## Parallel proprietary work

The Pro worker agent is implementing stage 04 under the separate `workers` repository on `codex/october-pro-services`. Its isolated SQL tests cover activation retries/concurrency, entitlement ownership/revocation, market DTOs, schema repairs and restricted RPCs. No live schema changes/deployments have occurred. Exact stable client contract is documented in the worker package README when committed; credentials/proof/fingerprint must be persisted before activation.

## Next stages

1. Close core spec and quality review; update this ledger and main checkbox.
2. Implement durable internal jobs using `00-jobs-contract.md`; integrate service lifecycle after migrations.
3. Implement local backups, then Pro client/remote backup/heartbeat services, existing setup/settings UI, logo service and final Docker integration.
4. Revisit baseline eight web unit failures and ensure final validation distinguishes repaired fixtures from production logic changes.
