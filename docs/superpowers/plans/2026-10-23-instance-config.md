# Instance configuration implementation plan

> **For agentic workers:** Use Superpowers implementation and review workflows. The user has authorised autonomous execution on master.

**Goal:** Replace the two legacy settings tables with `stash.instance_config`, with encrypted database secrets, `STASH_` environment overrides, simple administration forms, and configurable outbound DNS.

**Architecture:** A server-only configuration repository under `packages/database/instance-config` owns validated reads, environment precedence, secret encryption and transactional writes. Client-safe schemas describe settings without importing server code. Consumers resolve configuration at runtime. Network settings are handled by a dedicated server-only network package.

**Tech stack:** Existing TypeScript, PostgreSQL, Next.js, Zod, packages/crypto, and existing settings controls. Use Undici only if needed to support Node fetch DNS dispatch.

**Spec:** User request in this chat and the inspected live `stash.instance_config` schema.

## Global constraints

- Work on master and preserve the pre-existing changes captured in `.superpowers/instance-config/preexisting.patch`.
- Each setting uses `STASH_` plus its uppercase database column as its environment override.
- Only STASH_ENCRYPTION_KEY, AUTH_SECRET, CRON_SECRET and SECRET_HEALTHCHECK_AUTH_KEY are guaranteed environment secrets. Database connectivity must retain a bootstrap path independent of database-backed settings.
- Encrypt database secrets using packages/crypto; never return plaintext or encrypted secrets to browser responses or logs.
- Keep existing authorisation, CSRF protection, audit records, rate limits and concurrency protection.
- Keep the settings presentation simple and composed of movable sections.
- Use real schema evidence. Preserve data during migration, including legacy notification credentials.
- User requested autonomous work while away. Apply antislop during implementation as an explicit assumption, with existing Stash UI as direction: ENERGY 1 / RHYTHM 1 / MOTION 1.

## Review focus

- False, zero and empty environment overrides must have defined behavior and cannot accidentally reveal saved secrets.
- Concurrent administrators must not overwrite one another, and non-admins must not read secrets or change settings.
- Existing installations with legacy encrypted credentials must fail safely rather than discard unreadable data.
- DNS cache TTL, IPv6, forced IPv4, timeouts, private hosts and resolver failure must behave predictably.
- Both apps must function without optional integration environment variables, including changes saved after startup.

## Tasks

- [x] 1. Implement shared typed configuration schema, defaults, environment overrides, encryption, masked admin state, optimistic transactional updates, and regression tests.
- [x] 2. Add an upgrade migration based on the inspected schema; preserve legacy values, add missing version/private-key fields, remove legacy tables only after migration, update generated schema references and migration tests.
- [x] 3. Implement bounded cached DNS resolution and configured outbound requests, with tests for cache expiry, family selection, cancellation and invalid configuration.
- [x] 4. Move notifications to instance configuration and shared encryption, preserving existing UI contracts and delivery behavior; implement digest and Discord settings.
- [x] 5. Integrate all relevant web/API consumers, runtime public configuration, startup requirements and Docker overrides.
- [x] 6. Build reusable settings sections with safe secret replacement/removal, override explanations and saved/error/loading states. Validate desktop/mobile and both themes.
- [x] 7. Run focused suites, typechecks, lint and builds; obtain an independent review; fix meaningful findings and commit coherent changes.

## Design decisions

- Retain Stash's typography, colour tokens, controls and spacing to make the new settings feel native.
- Group fields by their operational purpose so each section can later move between tabs independently.
- Use normal text to identify environment overrides and configured credentials; these are real operational states.
- Use the existing primary button treatment for save actions, which are each form's focal point.
- No new visual assets, decorative motion, illustrations or marketing claims are needed.
- Integration cards use equal sizing to compare providers, following the user's supplied reference. Neutral letter marks identify providers without inventing brand artwork.
- Configure dialogs keep credentials out of the overview; explicit secret removal and masked presence prevent accidental disclosure or deletion.

## Accepted additions

- Optional integration switches default off, retain saved keys, and gate web/API/cron work; Redbark is required. Existing saved integrations retain enabled behavior during migration 0004.
- Date and time options use the exact requested formats and defaults, with scoped rendering preferences and unchanged input/API date formats. Migration 0005 adds checked columns.
- Integrations use a responsive card grid, immediate enable switches, and Configure dialogs. Omit the reference's title, breadcrumb, and Add Integration controls.
