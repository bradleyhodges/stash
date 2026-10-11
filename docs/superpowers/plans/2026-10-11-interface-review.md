# Web interface review

Implemented on master, 11 October 2026. The work preserves the existing visual design, financial calculations, forms and server component boundaries. No dependencies or data migrations were added.

## Changes

| Principle | Before | After | Main files |
| --- | --- | --- | --- |
| Keyboard navigation | No direct route past the sidebar; inconsistent focus indicators. | First-tab skip link focuses the main landmark, clears the sticky header, and uses a visible theme-aware outline. Navigation has an accessible name. | `app/components/layout/index.tsx`, `layout/sidebar/navigation.tsx`, `app/interaction.css` |
| Mobile navigation | Drawer appeared beneath the header, obscuring its first links. It had no accessible dialog title or close button. | Named modal, visible close action, correct layering, independently scrollable navigation and 44px touch targets. The desktop rail stays hidden during mobile hydration. | `packages/design-system/components/kumo/components/sidebar/sidebar.tsx`, `app/components/layout/index.tsx` |
| Account readability | Low-opacity labels, hard-coded light surfaces and desktop headings stacked on phones. | Theme-aware labels and surfaces; compact account/balance rows below the wide breakpoint. | `wealth/accounts/account-group.tsx`, `account-row.tsx`, `wealth/shared/workspace.tsx` |
| Filter layout | Search, selects and collapse controls overlapped at narrow widths. | Search and selects wrap into usable rows; actions wrap separately. | `wealth/accounts/form-filters.tsx` |
| Stable lists | Hover moved account balances, enlarged merchant logos and revealed transaction text by changing row height. | Reserved arrow space with opacity/translate feedback; consistent logos; supporting transaction descriptions always visible. | `wealth/accounts/account-row.tsx`, `wealth/transactions/row.tsx` |
| Mobile transactions | Desktop column labels and values stacked without a coherent reading layout. | A compact layout groups description, account, date, category, amount and review action; desktop retains its columns. | `wealth/transactions/table.tsx`, `row.tsx` |
| Contrast | Category colors controlled text contrast; several dark-mode links and figures used dark blue. Input boundaries were faint. | Category labels use readable neutral text with an optional color dot. Dark-mode links and figures use light blue. Field boundaries and fills have distinct tokens. | `wealth/transactions`, `wealth/cash-flow/totals.tsx`, `wealth/overview`, `wealth/planning`, `app/styles.css`, `app/interaction.css` |
| Property value semantics | Nested definition terms and values produced React HTML-nesting warnings; value-change badges had weak contrast. | Value and change are separate definition pairs with readable semantic badge colors. | `wealth/assets/property-card.tsx` |
| Text scaling | The page disabled mobile text-size adjustment. | Standard 100% text-size adjustment keeps the browser's text scaling behavior available. | `app/styles.css` |
| Discoverability and touch | Property photo actions required hover. Some composed controls escaped shared target sizing. | Photo actions remain visible, composed buttons retain a stable marker for touch sizing, help hit areas are 44px, and the rule action has a full-height target. | `wealth/assets/property-cover-dialog.tsx`, `wealth/shared/help-callout.tsx`, `wealth/transactions/review-dialog.tsx`, shared buttons |
| Press feedback | Broad `transition-all`; an opt-in Kumo animation moved buttons on hover and shrank them while focused. | 150ms transitions limited to color, borders, shadows and scale; enabled buttons compress to 0.96 only while pressed. `static` and `animate={false}` allow still controls. Loading buttons expose `aria-busy`. | `packages/design-system/components/button.tsx`, `kumo/components/button/button.tsx` |
| Dialog and drawer motion | Dialog keyframes restarted; sheets took up to 500ms. Sidebar translated without transitioning the corresponding CSS property. | Interruptible opacity/scale dialog transitions (180ms opening, 120ms closing); sheets use 240/160ms translate/opacity transitions; sidebar transitions translate/opacity. | `app/interaction.css`, shared `sheet.tsx`, Kumo sidebar |
| Quiet status and reduced motion | Saved status badges pulsed continuously. General reduced-motion rules could lose to utilities and delays. | Static status dots; reduced-motion rules take precedence, remove delays and smooth scrolling, and keep dialog scale at 1. | `wealth/shared/status.tsx`, `wealth/accounts/account-group.tsx`, `app/interaction.css` |
| Haptic intent | Capture listeners could pulse before cancellation; nested opt-outs were ignored; slider feedback did not check values. Development mode could play debug audio. | Feedback follows accepted activation; disabled/inert controls, modified clicks and opt-outs are respected. Slider feedback occurs once per changed gesture, including native range inputs. Reduced motion and hidden documents suppress pulses; cleanup cancels feedback and restores toast methods. Debug audio is disabled. | `app/components/haptics/interaction.ts`, `haptic-feedback-bridge.tsx`, `options.ts` |

Paths starting with `app/` are relative to `apps/web`; `wealth/` is relative to `apps/web/app/components`.

## Validation

- `pnpm --filter web typecheck`: passed. The final production build also ran TypeScript successfully.
- `node node_modules/vitest/vitest.mjs run` from `apps/web`: 340 passed, 1 skipped.
- `$env:NODE_PATH='C:\Users\bradley\Projects\stash\node_modules\.pnpm\node_modules'; node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.components.config.mts` from `apps/web`: 189 passed across 29 files.
- Biome checked all 32 changed/new source and test files without diagnostics.
- `$env:STASH_NEXT_DIST_DIR='.next-interface-polish'; pnpm --filter web exec next build`: passed, including all application routes. The existing `metadataBase` warning remains.
- New haptic regression tests cover React cancellation, nested opt-outs, disabled controls, modified activation, live reduced-motion preference changes, hidden documents, toast restoration, cancelled/unchanged sliders, and the actual shared slider's keyboard behavior.
- Mobile navigation regression test covers closed navigation being absent from the tab order, the accessible dialog name, and its close action. Existing shared button tests cover the new static opt-out without leaking a DOM attribute.

## Browser checks

Reviewed the authenticated local app in Chrome using the existing account data, without submitting financial edits or uploading/removing photos.

- Accounts: skip link is the first tab stop and focuses `main-content`; account filters have no document overflow at 320px, 768px or 1280px; dark-mode descriptions and account surfaces use the intended tokens.
- Navigation: drawer opens above the header, displays its first links and close button, scrolls independently, and Escape restores focus to the toggle.
- Transactions: compact rows at 390px; supporting descriptions are visible; a desktop row measures 49px both before and during forced hover; review dialog fits the viewport; Escape restores focus to its review button.
- Property: photo action remains at opacity 1 without hover, measures 44px high under coarse-pointer emulation, opens its dialog and receives focus again after dismissal. Reloading the corrected card confirms separate `dt/dd` pairs and no new browser errors.
- Reduced motion: computed dialog transition/animation duration is 0.01ms, smooth scrolling becomes `auto`, and press motion is gated by `motion-safe`.

Selected WCAG contrast calculations use sRGB relative luminance and the actual foreground/background tokens, including alpha compositing where needed:

| Pair | Ratio |
| --- | ---: |
| Previous account page description, `#1f2937` at 60% on white | 4.06:1 |
| Updated light description, `#737373` on white | 4.74:1 |
| Dark description, `#a5aec1` on `#10131c` | 8.33:1 |
| Light focus outline, `#114df7` on white | 6.13:1 |
| Dark focus outline, `#93b5ff` on `#171c28` | 8.35:1 |
| Light input border, `#81818d` on white | 3.85:1 |
| Dark input border, `#8b96ac` on `#202737` | 5.02:1 |
| Dark input placeholder, `#a5aec1` on `#202737` | 6.70:1 |

These are targeted checks, not a claim of complete WCAG conformance. Actual vibration strength and platform-specific haptic behavior require a supported physical device; browser and component tests verify dispatch policy only. No deployment was performed.

Browser viewport, theme, pointer, reduced-motion and forced-hover overrides were reset after testing.
