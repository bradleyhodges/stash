# Property valuation validation and delivery gate

Verified on 5 November 2026. Implemented across Stash and Stash Pro on
`codex/pro-property-valuations`. Unrelated concurrent changes were preserved.
No deployment, live-user migration or real-property mutation was performed.

## Important files

| Area | Files and purpose |
| --- | --- |
| Hosted service | Stash Pro `workers/pro-services/src/properties/`: strict extraction, address search, validation, cache, limits and bounded browser lifecycle. `src/worker.ts` and `src/entitlements.ts` enforce fresh subscription access. |
| Configuration | Stash Pro `workers/pro-services/wrangler.entitlements.jsonc`: browser and property rate-limit bindings. The tracked standalone scraper runtime was retired; its README points to the new service. |
| Contracts and data | Stash `packages/shared/src/wealth/property-valuations.ts`, `packages/database/wealth/property-automation.ts`, `property-valuations.ts`, and migration `0017-pro-property-valuations.sql`: typed wire data, trusted opt-in, durable claims, atomic history, source evidence and FX safeguards. |
| Core | `apps/server/src/services/properties/routes.ts`, Pro client/service and `jobs/properties/adapter.ts`: session/CSRF boundaries, fresh paid-change authorization and bounded monthly processing. |
| Interface | `apps/web/app/components/wealth/assets/property-fields.tsx`, `property-automation-control.tsx`, `use-property-search.ts`, `property-valuation-status.tsx`, `property-card.tsx`, `detail-values.ts`, and `apps/web/lib/wealth/client.ts`: country, linked address, opt-out, source evidence and protected commands. |
| Operations | `docs/property-valuations.md`: service boundaries, retries, financial semantics and rollout. |

The complete UI change inventory is in
[the grouped Before/After report](2026-11-05-pro-property-valuations-ui-report.md).

## Automated validation

Commands below were actually run. Counts are separate suites, not a claim of
coverage of all production behavior.

| Command / location | Result |
| --- | --- |
| `pnpm test` in Stash Pro `workers/pro-services` | 104 passed, 0 failed. Includes real browser extraction fixtures, rendered repeated/conflicting cards, date/money/confidence validation, hosted auth-before-cache, transport cancellation and browser cleanup failure handling. |
| `pnpm typecheck` and scoped `pnpm exec biome check` in pro-services | Passed. |
| `pnpm build` in pro-services | All four Wrangler deployment dry runs passed, including the browser-enabled entitlements bundle. No deployment occurred. |
| `pnpm --filter server test` | 400 tests: 399 passed, 1 skipped, 0 failed. |
| `pnpm --filter server build` and `pnpm --filter server typecheck` | Passed. |
| `pnpm --filter @repo/database exec tsx --conditions=react-server --env-file=.env --test tests/property-valuations.test.ts tests/property-valuations.integration.ts` | Final run: 7 passed. Disposable database exercised authorization, migrations, SKIP LOCKED concurrency, retries, stale claims, rollback, manual-value protection, Sydney dates and FX provenance. |
| `pnpm --filter @repo/database exec tsx --conditions=react-server --env-file=.env --test tests/migrations.integration.mjs` | 14 passed at feature migration 0017. Concurrent financial-calendar migration 0018 appeared later and was left to its owner. |
| `pnpm --filter @repo/shared test` | 3 passed. |
| `pnpm --filter @repo/database typecheck` and `pnpm --filter @repo/database exec tsc --project ../shared/tsconfig.json --noEmit --emitDeclarationOnly false` | Passed. Explicit compiler invocation avoids an unrelated shared-package compiler shim issue. |
| `pnpm --filter web exec vitest run --config vitest.components.config.mts lib/components/property-valuations.test.tsx lib/components/asset-details.test.tsx lib/components/property-actions.test.tsx lib/components/instance-entitlements.test.tsx` | Final run: 34 passed. Covers cancellation, stale responses, query bounds, malformed data, keyboard reopening, opt-out, country changes, protected routing, payloads and status. |
| `pnpm --filter web typecheck` | Passed. |
| `$env:STASH_NEXT_DIST_DIR='.next-property-validation'; pnpm exec next build` in `apps/web` | Passed after final UI fixes. Separate output directory preserved the running development app. |
| `pnpm lint:biome --check` on task-owned files | No findings in the scoped checks. |
| `git diff --cached --check` before feature commits | Passed. |

React Doctor's final broader tracked-file scan scored 88. It flagged the existing
unrelated `overview/pulse.tsx`, status-render complexity, and fetch-in-effect in
the dedicated cancellable debounce hook. The hook intentionally owns timer,
abort and stale-response cleanup; these warnings are not suppressed. Typecheck,
behavioral tests and browser checks passed. This report does not claim a clean
repository-wide lint or React Doctor run.

## Browser verification

The main agent used Chrome with the actual property components and application
CSS in an isolated, explicitly labelled test preview. Only the transport and
Next font loader were substituted in that preview; no production routes contain
fixture content. Addresses and numbers were clearly synthetic. The production
Next build independently validated the full application bundle.

- Selected Australia and a matching result using pointer and keyboard. The
  extracted form payload contained AU, all address fields, the opaque ID and
  automatic updates enabled.
- Escape dismissed results; ArrowDown reopened and selected the first result;
  Enter populated the property. Tab moved to the next field with a visible
  two-pixel blue focus outline. ArrowUp's last-result behavior has a regression
  test. Checkbox keyboard activation and occupancy opening/closing were checked.
- Disabled monthly updates and confirmed the form payload retained the linked
  ID with `automaticValuation: false`. Relinking a saved opted-out property kept
  the setting off. A user without Pro access could still disable existing checks;
  the control then prevented re-enabling.
- Edited address details and observed the old ID and automation clear. Selected
  New Zealand and confirmed manual address entry with paid matching unavailable.
- Viewed no-match and unavailable-service messages, stored AUD range/midpoint,
  confidence, source date, NZD property-currency distinction, last/next checks
  and subscription-paused status. Loading and late-response states are covered
  by component tests.
- Tested 375 x 812 and 1280 x 1000 viewport overrides in both themes. Document
  scroll width equalled viewport content width: no horizontal overflow.
- Measured normal-text contrast from computed styles: light secondary 4.73:1,
  dark secondary 8.33:1, dark input 13.21:1, dark primary 16.42:1. Optional badges
  initially measured 4.39:1; the property-only correction now measures 6.87:1 in
  both modes. Address controls, country trigger, result options and the checkbox
  target are at least 44 pixels high.
- Final browser error log was empty. Captured desktop/light and mobile/light/dark
  evidence under the task's local visualization directory.

Public autocomplete was also checked read-only against the real provider using
a generic address query; the returned shape matches the adapter. A live estimate
through deployed Cloudflare Browser Rendering remains a rollout check.

## Antislop delivery gate

Run by the main agent, scoped to the added/changed property interface. Every line
records a checked result; this is not a claim about unrelated application screens.

### Hard gate

- R-02 PASS: new property copy contains no em dash.
- R-03 PASS: both tested widths have equal content/scroll widths; source ranges and long form copy wrap.
- R-17 PASS: production values come from validated stored provider observations; preview values are visibly labelled test data.
- R-18 PASS: no testimonials or customer identities were added.
- R-23 PASS: existing Kumo components and navigation were retained; no assets or navigation were invented.
- R-24 PASS: no navigation links were added.
- R-25 PASS: measured text combinations exceed AA; minimum recorded normal-text ratio is 4.73:1 after the badge correction.
- R-26 PASS: country, address results, checkbox, occupancy and save extraction were exercised; protected save routing also passes integration tests.
- R-27 PASS: loading, no-match, unavailable, inactive and saved states have explicit copy and behavioral coverage.
- R-28 PASS: no FAQ was introduced.
- R-32 PASS: pointer and keyboard selection, Escape, arrow reopening, Enter, Tab, checkbox activation and visible focus were verified.
- R-33 PASS: feature source and CSS classes were edited directly; no external script patches application UI source.
- R-34 PASS: both themes were inspected at desktop/mobile sizes and their contrast was measured.
- R-35 PASS: final production web build passed; the recorded click-through above covers the feature controls; browser error log was empty.
- R-36 PASS: no security, compliance, customer or performance marketing claims were added.
- R-37 PASS: the spec declared existing Stash/Kumo direction and ENERGY 1 / RHYTHM 1 / MOTION 1 before implementation.
- R-38 PASS: production content is source-backed; synthetic preview data is visibly identified and excluded from application routes.

### Purpose gate

- R-01 PASS: no gradients or glows added; contrast establishes field hierarchy.
- R-04 PASS: existing country/occupancy chevrons communicate disclosure; no decorative icons added.
- R-06 PASS: existing app typography retained for continuity; no display or monospace type introduced.
- R-07 PASS: no decorative background pattern added.
- R-08 PASS: no decorative arrows added to actions.
- R-09 PASS: existing Optional badges communicate field requirements; no promotional badges added.
- R-10 PASS: no glass effects added.
- R-12 PASS: existing input elevation retained to distinguish controls; no blanket large shadows added.
- R-13 PASS: no glow styling added.
- R-14 PASS: source evidence sits inside the existing property card; no uniform feature-card grid added.
- R-19 PASS: no new entrance animation system; existing restrained form/disclosure behavior fits MOTION 1.
- R-22 PASS: no illustrations added.

### Liveliness

- Dials PASS: ENERGY 1 / RHYTHM 1 / MOTION 1 are explicit in the design spec.
- Consistency PASS: compact form sections and restrained controls follow those dials.
- Focal point PASS: address selection leads the editor; the property's value remains primary in the card.
- Whitespace PASS: country/address, monthly setting, occupancy and source evidence form distinct groups.
- Accent PASS: existing blue focus/selection treatment identifies the active control without decorating every surface.
- Identity PASS: existing Kumo field, disclosure and property-card patterns recur consistently.
- Design Read PASS: existing Stash property editor and components were inspected and recorded before UI work.

### Craftsmanship and consistency

- C-1 PASS: decisions follow explicit country, source evidence, opt-out and accessibility requirements.
- C-2 PASS: changed controls have verified handlers, keyboard behavior and protected persistence routing.
- C-3 PASS: every added section handles address linking, automation or source/check evidence.
- C-4 PASS: tested themes, widths, errors, access changes and keyboard paths remain usable.
- C-5 PASS: no fabricated claims or production data were added.
- R-05 PASS: existing form and card composition retained; no marketing template introduced.
- R-11 PASS: existing input, checkbox and disclosure shapes retained; controls are not uniformly pills.
- R-15 PASS: action copy identifies the operation, including Update value monthly and existing Record valuation.
- R-16 PASS: no marketing buzzwords added.
- R-20 PASS: address linking, financial value provenance and per-property scheduling are specific to Stash's property workflow.
- R-21 PASS: both existing themes are supported; no forced theme or production theme toggle added.
- R-29 PASS: existing neutral tokens and focus accent retained; scoped badge contrast uses an existing neutral token.
- R-30 PASS: no external product design was copied.
- R-31 PASS: hierarchy groups address, setting and evidence; spacing separates them; existing type and surfaces preserve app continuity.

## Commits and rollout limits

Stash:

- `3567ddf` feat(packages/database): persist protected property valuation automation
- `aff8cc4` fix(packages/database): allow confirmed legacy property links
- `6762193` fix(packages/database): preserve manual values and Australian source dates
- `e103d59` feat(server): schedule licensed monthly property valuations
- `985723b` feat(apps/web): connect Pro property search and monthly valuations
- `4f2a220` fix(apps/web): reopen property address results with arrow keys
- `987c39d` fix(apps/web): improve property optional label contrast

Stash Pro:

- `b5c5655` feat(pro-services): host licensed Australian property estimates
- `d3c79e5` fix(pro-services): validate estimates on the Australian calendar
- `9cbfd6e` fix(pro-services): contain asynchronous browser cleanup failures

Independent review findings were reproduced and fixed, including launch/cleanup
deadlines, legacy same-ID confirmation, calendar interpretation and UI keyboard
behavior. The final independent UI review found no further substantive issues.

Deploy the entitlements worker and roll out Stash's registered migration through
normal deployment. Smoke-test a live estimate from Cloudflare with an eligible
subscription before enabling the feature for production users. Retire any old
deployed standalone worker separately. Upstream markup or access restrictions
can still change; failures preserve the last financial value and expose retry
status. Neither live Cloudflare scraping nor production subscription lifecycle
was exercised end-to-end during this change.
