# Property valuation UI implementation report

## Status

UI implementation completed in `apps/web` only.
Commit: `985723b` (`feat(apps/web): connect Pro property search and monthly valuations`).
Database/shared implementation remains in `3567ddf`; no further database/shared/server/Stash Pro changes were made during this UI task.
Existing unrelated wealth overview, design-system and dependency changes were preserved.

This report is retained with the feature's implementation and validation records.

## Design direction and skills

Applied the explicitly selected antislop during mode and make-interfaces-feel-better guidance to the existing Stash Kumo property form. Direction: ENERGY 1 / RHYTHM 1 / MOTION 1. The existing form and property-value hierarchy remain the focal points. Country precedes address; the monthly control sits with its linked address; source evidence sits inside the existing property card. No assets, navigation, decorative badges, gradients, new colors or animation systems were introduced.

Read the app's AGENTS instructions and installed Next.js client-boundary documentation. Used direct source edits. Ran React Doctor and removed all findings introduced in this UI area without suppressions.

## Before / After changes

### Explicit inputs and ownership

| Before | After |
| --- | --- |
| Property form had no explicit country. | `property-fields.tsx` adds the existing SelectField with country choices from the lightweight existing holidayLocations dataset. Unknown remains Not specified; currency never implies country. Unsupported saved two-letter countries remain representable. |
| Provider reference was an editable optional ID with copy saying saving never enabled estimates. | Provider reference is a read-only linked value from address selection. The old manual ID editor and its misleading copy are removed. |
| Property details extraction had only addresses, occupancy and provider ID. | `detail-values.ts` also reads explicit country and automation. The whitelist never echoes valuationSync into input. |
| Every wealth mutation used /api/wealth. | `lib/wealth/client.ts` routes only property asset.create/update to /_core/properties/command. Existing CSRF headers, JSON request ID, explicit retry behavior, error handling and cache invalidation are preserved. Property manual valuations/archive and all other asset commands keep their existing route. |

### Accessible address search

| Before | After |
| --- | --- |
| Addresses were manual-only. | Street address supports AU-only matching when the instance has confirmed market_data capability. Other countries and unpaid users retain manual fields. |
| No lookup request lifecycle. | `use-property-search.ts` debounces for 300ms, waits for at least three characters, cancels superseded/unmounted work, ignores late replies, applies a ten-second deadline and validates the complete shared search response before rendering at most seven suggestions. |
| Hosted query size and manual input size could conflict. | Search makes no request above 160 characters and explains how to continue manually; the full 240-character manual street field is preserved without truncation. |
| No address result keyboard support. | The street field exposes an associated combobox/listbox with labelled options, ArrowUp/ArrowDown/Enter selection, Escape dismissal without closing the editor, Tab dismissal and active-option scrolling. Focus stays in the street field. |
| No lookup feedback. | Explicit subscription-check, subscription-required, loading, no-match, malformed/unavailable response and manual-entry guidance. Result counts use singular/plural text. Raw provider errors are never displayed. |
| A matched ID could remain after manual edits. | Editing street, line 2, suburb, state, postcode or country clears the match and disables automation. Non-street edits keep street suggestions dismissed, preventing a stale popup over later form controls. |
| Selecting an address required manual field entry. | A valid selection populates street, city, state and postcode, preserves the opaque case-sensitive provider ID, sets AU explicitly and clears obsolete line 2. |

### Monthly control and preserved forms

| Before | After |
| --- | --- |
| No per-property automation setting. | `property-automation-control.tsx` provides Update value monthly, explaining realestate.com.au, the midpoint, replacement after saving and server-side currency conversion. |
| No paid-control state. | Enabling requires confirmed capability, AU and a linked address. Existing linked settings remain visible; disabling always remains possible after subscription access ends. |
| No deliberate opt-out semantics during matching. | New linking defaults on, while an existing explicit opt-out or an opt-out in the current draft stays off when another result is selected. |
| Occupancy and ID shared an optional section. | Occupancy retains its dates/help in its own existing optional section. Financing, manual value actions, occupancy validation and the enclosing save/draft lifecycle are preserved. |
| Related editor settings changed through multiple independent state updates. | Country, address, reference and automation live in one atomic draft object. The handler-only opt-out preference uses a ref; focused helpers own keyboard and ARIA logic. |

### Source evidence and check states

| Before | After |
| --- | --- |
| Property card showed only financial value, finance and existing actions. | `property-valuation-status.tsx` adds a compact section inside the existing card only for linked properties or stored estimates, leaving unlinked manual cards unchanged. |
| No source quote evidence. | Shows realestate.com.au source date, AUD midpoint, AUD range and confidence, with tabular numerals. For another property currency, explicitly names that separate display currency. |
| No check status. | Shows first-check waiting, enabled, disabled, subscription-checking, paused access, failed check, last check and next check where applicable. Data-unavailable, FX-unavailable and actual credential/license codes have safe, specific copy. |
| No failed-FX explanation. | Missing recent FX explains that the saved financial value stays unchanged and a retry will occur; original quote figures remain clearly AUD. Manual Record valuation remains available through existing actions. |

### Contrast, targets and restrained layout

| Before | After |
| --- | --- |
| Existing shared input defaults rendered black property text on dark backgrounds in the main agent's browser harness. | Property-only text-kumo-default overrides cover country, address and occupancy controls. Shared controls were not broadly changed. |
| Existing input/trigger heights were 32 to 36px. | Property-only controls and the country trigger wrapper are 44px. Result options are at least 44px and wrap long addresses. |
| The Kumo checkbox's inherited label was missing from the browser accessibility name. | Monthly checkbox has an explicit matching accessible name and a 44px invisible target within a 44px row, preserving its compact visible shape. |
| No search status or popup layout. | A reserved status line and bounded scrollable list stay inside the form flow. Existing spacing, tokens, form sections and theme behavior are reused. No extra cards or decorative motion are added. |

## Validation

Final successful checks:

- `pnpm --filter web typecheck`.
- `pnpm --filter web exec vitest run --config vitest.components.config.mts lib/components/property-valuations.test.tsx lib/components/asset-details.test.tsx lib/components/property-actions.test.tsx lib/components/instance-entitlements.test.tsx`: four files, 32 tests passed.
- New property suite covers unknown/AU/non-AU country state, confirmed capability gating, debounce and minimum input, keyboard selection, writable-only payloads, explicit opt-out preservation, manual invalidation, stale replies/abort, empty/malformed/unavailable responses, country changes, inactive opt-out, long-query bounds, non-street popup dismissal, protected endpoint routing for create/update, unchanged routes for vehicle/manual valuation, CSRF, request ID/payload integrity, cache invalidation, saved AUD/NZD distinction and safe pause/failure messages.
- Existing asset details, property action/draft retry and entitlement tests passed with the new fields.
- Scoped `pnpm lint:biome --check` over all nine changed web TypeScript/TSX files: zero findings.
- `npx react-doctor@latest --verbose --scope changed`: score 90, one remaining warning in the pre-existing unrelated `overview/pulse.tsx`. No property UI diagnostics remain. Initial own complexity/handler-state warnings were fixed rather than suppressed.
- `git diff --cached --check` passed before committing.

Tests were first observed failing for missing country/search/control behavior and endpoint routing. Additional browser-reported popup and long-query bugs received failing regression tests before their fixes.

## Browser handoff and limits

The main agent owns the integrated browser run and final antislop Delivery Gate. It is using an isolated test-only harness with actual components and app CSS, without real-user writes. Main reported successful country selection, result loading, keyboard lookup and no horizontal overflow, and reported the dark-control/checkbox-name/popup issues that this implementation corrected. Those reports are not a substitute for the main agent's final recorded theme/mobile/accessibility clickthrough and contrast measurements after the fixes.

No live provider validation, user mutation, deployment, full production build or real-property save was performed by this UI subtask. The report does not claim those checks passed. Final integrated/browser evidence belongs in the main delivery report.

## Final keyboard QA follow-up

The final browser review found that Escape dismissed available results but the arrow keys could not reopen them. Two new component regressions were observed failing before the fix.

### Keyboard continuity

| Before | After |
| --- | --- |
| ArrowDown and ArrowUp only received visible suggestions, so a dismissed popup could not reopen despite the keyboard guidance. | Keyboard handling receives the latest validated search results independently of their visibility. ArrowDown reopens at the first result; ArrowUp reopens at the last result. Both retain focus in the street input. |
| A previous active index could remain after dismissal. | Reopening explicitly resets to the first/last option. Enter only selects when the list is expanded, preventing hidden-option selection. |
| Scrolling only reacted to active-index changes. | Scrolling also reacts to popup expansion, keeping a reopened final option visible even if its index did not change. |
| Escape and Tab behavior needed regression protection. | Tests verify Escape still prevents default and stops propagation for an open popup, Tab dismisses without preventing its default behavior, and Enter after reopening prevents a manual-form submit while selecting the correct provider reference. |

Follow-up validation: web typecheck passed; four affected component files passed with 34 tests; two-file scoped Biome reported zero findings; staged whitespace check passed. The fix is committed separately as `4f2a220` (`fix(apps/web): reopen property address results with arrow keys`).

The post-commit-context React Doctor scan included 22 tracked files rather than the earlier 18-file snapshot (which had omitted new untracked modules). It reported score 88 with the unrelated pulse complexity warning, status-render complexity in property-valuation-status.tsx, and fetch-in-effect in use-property-search.ts. The latter two modules were unchanged by the keyboard fix. The fetch effect deliberately implements the independently tested input debounce, deadline, cancellation and stale-response rejection; the diagnostic is architectural guidance rather than evidence of a request race. The status warning is a maintainability observation. Neither was suppressed, and neither is introduced by the isolated keyboard diff. This broader scan supersedes the earlier statement that only the pulse warning remained.

## Optional label contrast follow-up

### Readable optional labels

| Before | After |
| --- | --- |
| Main measured the existing shared Optional badge text on its light badge background at 4.39:1 in the property form, below the 4.5:1 threshold. | Property country, address and occupancy controls apply a descendant data-slot=badge override through their existing containerClassName prop. Optional badge text now uses gray-600 in both themes; the shared Badge and Field components remain unchanged. |

The Badge implementation was inspected to confirm data-slot=badge. One-file scoped Biome and staged whitespace checks passed. No new test was added for this simple style correction as requested. Main owns rebuilt-preview contrast measurement. This follow-up is committed separately as `987c39d` (`fix(apps/web): improve property optional label contrast`).
