# Instance configuration verification

Verified locally on 23 October 2026. This records implementation checks, not a deployment to an external environment.

## Scope

- Migrations 0003, 0004 and 0005 consolidate settings, encrypt credentials, add integration switches and add checked date/time formats.
- Web, API, scheduled work, notifications, public identity settings and outbound networking use runtime configuration with exact `STASH_` overrides.
- Integration cards provide immediate switches and Configure dialogs. Redbark cannot be disabled. Disabled providers retain credentials and cached records.
- Personal Stripe availability and rental payment coverage include the instance switch; disconnected or disabled imports cannot count as complete coverage.
- Display preferences apply through a scoped provider, with no process-global formatting changes or changes to machine-readable dates.

## Automated and runtime checks

| Check | Result |
| --- | --- |
| Web server suite: `pnpm exec vitest run --maxWorkers=2` in apps/web | 1,485 passed; 24 opt-in tests skipped |
| Web component suite: `pnpm exec vitest run --config vitest.components.config.mts --maxWorkers=2` | 604 passed before the final card addition |
| Final settings, dialog, save-refresh, layout and display component checks | 50 passed |
| Final Stripe availability component checks | 18 passed |
| Shared time formatting suite | 33 passed |
| `pnpm --filter @repo/database test:migrations` | 7 passed using isolated databases |
| `pnpm --filter @repo/database test:instance-config:integration` | 9 passed using an isolated database |
| `pnpm --filter @repo/database test:instance-config` | 9 passed |
| `pnpm --filter @repo/network test` | 22 passed using local HTTP and DNS fixtures |
| Authentication origin and database connection checks | 11 passed |
| Integration entry-point gates | 7 passed, including absent Redbark credentials |
| Admin configuration routes and version lookup | 17 passed |
| Docker bootstrap, scheduler supervision and readiness checks | 12 passed |
| Direct web, API, database, auth, notifications and network TypeScript checks | Passed |
| Production Docker builds | Web and API compiled successfully |
| React Doctor, changed scope | Score 78 unchanged; no new findings after resolving the Stripe complexity warning |
| Biome, changed production files | Passed without suppressions |

The real production-container smoke check used a disposable PostgreSQL database,
generated restricted database credentials, and only four supplied deployment
secrets. It verified administrator creation, sign-in without a URL environment
variable, both readiness endpoints, authentication and CSRF rejection, version
conflicts, masked credential responses, encrypted persistence, mandatory Redbark,
exact date/time validation, and successful skips for unavailable integrations.
A second real API check proved that environment `false` overrides database `true`
even when saved and environment provider credentials are present.
The live Stash API card switch was enabled, verified after a browser reload, then
disabled and verified again. Its original value and the original light theme
were restored. Configure keyboard focus, mobile dialogs and the one/two/three
column layouts were checked in the browser.

The changed-file Biome scan found only three pre-existing test-format findings in
bill-matching, budget-editor and investment-super-forms. The same findings were
reproduced against HEAD; their original formatting was retained to avoid unrelated
churn. No rule was disabled. A broad `pnpm --filter api typecheck` also selected
apps/pro, whose existing Next.js 16.4.0/16.4.1 type mismatch failed; direct apps/api
checking and both production builds passed.

## UI delivery gate

The primary agent reviewed source, browser evidence and test results. The review
covers the new controls and integration layout. Concurrent user edits to the
surrounding settings layout and About tab were preserved.

- R-02 PASS: new settings and integration copy contains no em dash; the touched Stripe attention message uses a period.
- R-03 PASS: responsive cards use one, two and three columns; mobile browser measurements found no page overflow.
- R-17 PASS: the UI contains no fabricated statistics.
- R-18 PASS: the UI contains no testimonials or invented people.
- R-23 PASS: existing Stash branding remains; provider letter marks are identifiers, not invented logos.
- R-24 PASS: the only new navigation action points to the existing Income page.
- R-25 PASS: measured helper text meets AA in both themes; dark card description contrast is 8.33:1 and switch tracks/thumbs were corrected.
- R-26 PASS: switches send versioned patches; Configure opens a working dialog; save, cancel, reload and explicit removal have tested handlers.
- R-27 PASS: loading, absent credentials, validation, saving, conflict, environment lock and revoked-access states are implemented and tested.
- R-28 PASS: no FAQ was added.
- R-32 PASS: keyboard tab navigation and selections work; Enter opens Configure, Escape closes it, and focus returns to its trigger.
- R-33 PASS: features and styles are implemented in repository source files.
- R-34 PASS: browser checks cover light and dark settings and integration cards.
- R-35 PASS: both apps were built and run; browser interaction checks and component tests cover the new controls without sending real provider messages.
- R-36 PASS: product copy describes observed configuration behavior, not unmeasured security or performance claims.
- R-37 PASS: direction comes from the existing Stash interface and the user's integration-card reference; dials are ENERGY 1 / RHYTHM 1 / MOTION 1.
- R-38 PASS: provider descriptions reflect existing consumers; Stash and CoinMarketCap explicitly disclose the absence of automatic imports.
- R-01 PASS: no decorative gradients or glows were introduced.
- R-04 PASS: neutral letter identifiers name providers; no decorative icon family was added.
- R-06 PASS: existing application typography is retained for consistency.
- R-07 PASS: no background grids or dot patterns were introduced.
- R-08 PASS: no decorative arrows were added.
- R-09 PASS: Required, credential presence and environment-managed text communicate actual states.
- R-10 PASS: no glass effects were introduced.
- R-12 PASS: card boundaries use existing border tokens without elevated floating panels.
- R-13 PASS: no glows were added.
- R-14 PASS: equal integration cards intentionally support comparison and match the requested layout.
- R-19 PASS: only existing control/dialog transitions are used, consistent with MOTION 1.
- R-22 PASS: no generic illustrations were introduced.
- Dials PASS: ENERGY 1 / RHYTHM 1 / MOTION 1 is declared in the implementation plan and followed in the final controls.
- Focal point PASS: each card leads with its provider name and groups its actions in the footer; dialogs focus on configuration.
- Whitespace PASS: card padding separates identity, description and actions; forms group related fields.
- Accent PASS: Stash's existing blue is reserved for selection, enabled controls and primary actions.
- Identity PASS: existing typography, color tokens, field wrappers and dialog controls make the additions part of Stash.
- Design read PASS: existing Stash settings for instance administrators guided the original plan; the user's reference guided the integration grid.
- C-1 PASS: layout, typography, color and identifier choices have explicit reasons in the plan.
- C-2 PASS: no new inert control or decorative menu is presented as an action.
- C-3 PASS: sections are derived from actual configuration fields and integration boundaries.
- C-4 PASS: automated failure/permission states and browser keyboard, mobile and theme checks cover the new controls.
- C-5 PASS: no testimonials, adoption figures or unsupported outcomes were added.
- R-05 PASS: the requested comparison grid is used only for integrations; ordinary settings retain form sections.
- R-11 PASS: existing inputs, buttons, switches and cards keep their established radius hierarchy.
- R-15 PASS: actions use Configure, Save changes, Save credentials, Cancel, Reload settings and Manage Stripe accounts in Income.
- R-16 PASS: copy describes concrete provider work without marketing superlatives.
- R-20 PASS: Stash navigation and design-system primitives are retained rather than importing another product's visual language.
- R-21 PASS: the existing light/dark preference remains available and both themes were checked.
- R-29 PASS: neutral surfaces and the existing blue accent remain the active palette.
- R-30 PASS: the supplied screenshot informs card structure; Stash's own spacing, typography and controls are used.
- R-31 PASS: the implementation plan records reasons for grouping, cards, typography, spacing, identifiers and credential dialogs.

## Operational notes

The local database was backed up before migration and upgraded successfully.
Remote installations still need their deployment migration. Legacy encrypted data
requires its old encryption key for that migration once; the new key must remain
stable afterwards. Real provider deliveries or paid API requests were not needed
for validation. See [Instance configuration](instance-configuration.md) for the
configuration and upgrade contract.
