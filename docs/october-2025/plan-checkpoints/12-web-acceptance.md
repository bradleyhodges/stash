# Web acceptance repairs — 2026-11-02

## Completed slice

- Admit the exact anonymous `/setup` page while preserving security headers,
  CSRF protection and authentication on neighboring/nested routes. Core still
  owns setup admission and mutations. Make sign-out a native navigation so
  Next prefetch cannot end the session.
- Separate the shared workspace container from the page header for client
  settings composition. Preserve the existing layout and styling.
- Repair log/user list structure and invalid paragraph nesting, retain cash-flow
  coverage in populated reports, and give animated field groups stable keys.
- Revalidate submitted conditional fields when required/disabled changes without
  remounting the input. Preserve current-user role protection and pending state.
- Compose settings tooltip triggers with the actual buttons, removing nested
  controls. Name credential removal actions and keep environment-managed secret
  descriptions visible. Label Redbark as required.
- Refresh stale component expectations for shared logo routing, current control
  labels, font setup and the existing dropdown customization.

## Executed validation

- `pnpm --filter web typecheck`: pass.
- From `apps/web`, `pnpm exec vitest run --config vitest.components.config.mts
  --reporter=json --outputFile=.data/component-review-current.json`: **712 tests
  passed**, zero failures. jsdom still reports its unimplemented `confirm` and
  `scrollTo` methods in unrelated tests; these were not suppressed.
- Focused component run (notification settings, users, wrapper exports,
  encryption and navigation): **70 passed**.
- `pnpm exec vitest run lib/notifications/proxy-auth.test.ts`: **11 passed**.
- `pnpm lint:biome --check <24 changed web files>`: zero findings.
- `git diff --check`: pass.
- Authenticated browser at `https://web.stash.localhost/settings/application`:
  integrations load with Required Redbark; current user's Admin role has no
  edit action; proper user list children; no nested buttons or console errors
  in the inspected settings views. No saved settings or roles were changed.

## Still open in the overall plan

Full AUD/NZD/USD support was missed by the older stage list. The source plan's
last section explicitly requires it. Current setup options, budget totals,
cash-flow totals, wealth summaries/snapshots and many labels still assume AUD.
Saved budget allocations and planning amounts also lack an explicit currency;
preserve their existing AUD meaning in a migration rather than reinterpreting
them when the instance default changes. This requires dedicated implementation
and validation stages, not merely adding two select options.

The notification deployment/configuration audit in the separate Stash Pro repo,
updated-container smoke and final requirement audit also remain. Keep the local
Portless development instance running. Do not mark the goal complete.

## Working-tree boundaries

User-owned CSS, removed Public Sans fonts, dropdown implementation, confetti hook,
design-system package changes, lockfile and Turbo config remain outside this
commit. The old root `.codex-web-components-review.json` report is not a source
artifact and is not committed. Proprietary worker sources belong in
`C:/Users/bradley/Projects/stash-pro/workers`.
