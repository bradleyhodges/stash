# Stash style guide

This guide covers the Stash web app, including the signed-in portal, sign-in and
setup. Put the amount, period and currency where readers can see them together.
Use colour and motion to clarify an action, a change or a state.

## Brand and logos

The name is **Stash**. Use **Stash Pro** when referring to Pro membership or
activation. Stash blue is `#114df7`, the fill of the colour mark and the app's
`--primary` value. [Stash assets](../packages/design-system/branding/stash/) ·
[Web stylesheet](../apps/web/app/styles.css) ·
[Pro settings](../apps/web/app/components/settings/application/pro/pro-panel.tsx)

| Asset                                                                       | Use                                                                                                                                                                                                            |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Horizontal logo](../packages/design-system/branding/stash/logo@colour.svg) | Symbol and wordmark together. Use the colour, black or white export that reads clearly on the background. Sign-in uses the white logo on its desktop illustration and the colour logo above the narrow layout. |
| [Symbol](../packages/design-system/branding/stash/icon@colour.svg)          | Use where the wordmark already appears separately or space calls for a compact mark. Black and white exports are also available.                                                                               |
| [Wordmark](../packages/design-system/branding/stash/wordmark@black.svg)     | Use the black or white wordmark as text artwork alongside the separate symbol.                                                                                                                                 |
| [Pro badge](../packages/design-system/branding/stash/pro-badge@colour.svg)  | The sidebar appends this badge when the entitlement response confirms the instance's Pro identity.                                                                                                             |

Keep the artwork's aspect ratio and give it enough space to read against the
surface. The sidebar uses `h-5 w-auto` for its symbol and wordmark. The sign-in
logo uses `h-12 w-auto` on the desktop illustration and `h-6 md:h-8 w-auto` in
the narrow layout. Give an identifying logo an accessible name where it supplies
the only label and hide repeated decorative marks from assistive technology.
[Sidebar branding](../apps/web/app/components/layout/instance-brand.tsx) ·
[Entitlement response](../apps/web/lib/instance-services/contracts.ts) ·
[Sign-in logos](<../apps/web/app/(routes)/(unauthenticated)/auth/(components)/stash-logo.tsx>)
· [Sign-in layout](<../apps/web/app/(routes)/(unauthenticated)/auth/page.tsx>)

## Themes and tokens

The [root layout](../apps/web/app/layout.tsx) loads
[the web stylesheet](../apps/web/app/styles.css), which imports
[shared theme tokens](../packages/design-system/styles/globals.css),
[Kumo styles](../packages/design-system/components/kumo/styles/kumo.css) and
[app interaction styles](../apps/web/app/interaction.css). Read the app
overrides and the imported styles together when checking a value. The tables
below describe the web root before any component-specific overrides. Update the
matching examples here when their source changes.

The [theme provider](../packages/design-system/providers/theme.tsx) uses
`next-themes` to set the class, `data-mode` and `data-theme` on `<html>`. It
defaults to light and supports the device setting. Settings exposes **Use device
setting**, **Light** and **Dark**. The Tailwind `dark:` variant follows `.dark`.
The portal's dark palette uses `:root[data-mode="dark"]`, while Kumo also
resolves `light-dark()` through the active `color-scheme`.
[Colour theme preference](../apps/web/app/components/settings/preferences/theme-preference.tsx)
·
[Kumo binding](../packages/design-system/components/kumo/styles/kumo-binding.css)

Stash colour variables hold complete CSS values, such as hex, `oklch()`,
`light-dark()` and aliases. Tailwind's `@theme inline` connects the variables to
utilities such as `bg-card` and `text-foreground`. Use `var(--foreground)` for a
CSS consumer and `var(--color-kumo-line)` for a Kumo border. Use
`var(--text-color-kumo-subtle)` for Kumo subdued text in custom CSS. Keep the
utility's surface and the matching text token together.
[Tailwind theme variables](https://tailwindcss.com/docs/theme#referencing-other-variables)
·
[Kumo palette](../packages/design-system/components/kumo/styles/theme-kumo.css)

## Surfaces, text and borders

Use Kumo roles in the portal shell and its wealth workspaces. The shell uses
`bg-kumo-base` for the page, `bg-kumo-elevated` for the sidebar and a
translucent elevated fill for the sticky header.
[Portal shell](../apps/web/app/components/layout/index.tsx)

| Kumo utility           | Light                    | Dark      | Role                                  |
| ---------------------- | ------------------------ | --------- | ------------------------------------- |
| `bg-kumo-base`         | `#ffffff`                | `#10131c` | Page and base surface                 |
| `bg-kumo-elevated`     | `oklch(0.98 0 0)`        | `#171c28` | Raised surfaces and shell chrome      |
| `bg-kumo-recessed`     | `oklch(0.965 0 0)`       | `#0d1018` | Inset surfaces                        |
| `bg-kumo-overlay`      | `oklch(0.9875 0 0)`      | `#1b2130` | Floating surfaces                     |
| `bg-kumo-tint`         | `oklch(0.97 0 none)`     | `#222c40` | Section frames and interaction fills  |
| `bg-kumo-control`      | `#ffffff`                | `#202737` | Control fill                          |
| `border-kumo-line`     | `oklch(0.145 0 0 / 0.1)` | `#30394b` | Section, row and shell dividers       |
| `border-kumo-hairline` | `oklch(0.935 0 0)`       | `#293244` | Quiet dividers and control edges      |
| `text-kumo-default`    | `oklch(0.205 0 none)`    | `#eef1f9` | Main text                             |
| `text-kumo-subtle`     | `oklch(0.556 0 none)`    | `#a5aec1` | Supporting text on a suitable surface |

Shared shadcn components use these roles alongside Kumo. Use `card-foreground`
on `card` and `popover-foreground` on `popover`. The dark portal aligns several
pairs across the two systems. The light palettes distinguish them.
[Web overrides](../apps/web/app/styles.css) ·
[Shared tokens](../packages/design-system/styles/globals.css)

| Token                                                 | Light                                            | Dark                                         | Role                                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `background`, `card`, `popover`                       | `oklch(1 0 0)`                                   | `#10131c`, `#171c28`, `#1b2130` respectively | Page, card and popup surfaces                                                                                   |
| `foreground`, `card-foreground`, `popover-foreground` | `oklch(0.141 0.005 285.823)`                     | `#eef1f9`                                    | Text on the corresponding surface                                                                               |
| `muted`                                               | `oklch(0.967 0.001 286.375)`                     | `#202737`                                    | Quiet fill                                                                                                      |
| `muted-foreground`                                    | `oklch(0.552 0.016 285.938)`                     | `#a5aec1`                                    | Supporting text                                                                                                 |
| `accent`, `sidebar-accent`                            | `oklch(0.967 0.001 286.375)`                     | `#222c40`                                    | Neutral interaction fill                                                                                        |
| `accent-foreground`, `sidebar-accent-foreground`      | `oklch(0.21 0.006 285.885)`                      | `#eef1f9`                                    | Text on the corresponding accent                                                                                |
| `border`, `sidebar-border`                            | `oklch(0.92 0.004 286.32)`                       | `#30394b`                                    | Edges and separators                                                                                            |
| `input`                                               | `#ebebeb`                                        | `#8b96ac`                                    | Field edge token. In dark mode, the app gives input, textarea and select-trigger slots a separate `muted` fill. |
| `sidebar`, `sidebar-foreground`                       | `oklch(0.985 0 0)`, `oklch(0.141 0.005 285.823)` | `#171c28`, `#eef1f9`                         | Sidebar tokens for shared primitives                                                                            |

`Section` wraps a tinted, bordered `Frame` around its header and panel, with a
top border and no panel shadow. Use the shared `Card` where its card layout
fits. For modal elevation the web stylesheet applies `shadow-xl` to dialog
content and `bg-black/20 backdrop-blur-sm` to the dialog overlay.
[Section](../apps/web/app/components/wealth/shared/section.tsx) ·
[Card](../packages/design-system/components/ui/card.tsx) ·
[Web stylesheet](../apps/web/app/styles.css)

## Accent, selection and status

- Use `primary` for high-emphasis actions. It is `#114df7` at the web root in
  both modes, paired with `primary-foreground` (`oklch(0.985 0 0)`). Kumo's
  primary button uses `bg-kumo-brand` and white text. The brand fill uses
  `primary` in light mode and `primary-400` in dark mode. Check each pairing
  separately. [Web stylesheet](../apps/web/app/styles.css) ·
  [Button variants](../packages/design-system/components/kumo/components/button/button.variants.ts)
- Use [TextLink](../apps/web/app/components/wealth/shared/text-link.tsx) for
  in-flow app links. It uses `text-kumo-link`, an underline on hover and a focus
  outline. Use descriptive link text and keep the visible state when tabbing.
- Keep the selected state visible and programmatic. The
  [sidebar](../apps/web/app/components/layout/sidebar/navigation.tsx) uses
  `data-active` and highlights the icon, with a tint and lighter blue text in
  dark mode.
  [ViewTabsList](../apps/web/app/components/wealth/shared/view-tabs.tsx) uses
  the `line` tab variant, which underlines the active tab, in a wrapper that
  scrolls horizontally by default.
  [UrlTabs](../apps/web/app/components/wealth/shared/url-tabs.tsx) connects
  views that need a shareable selection to the URL.
  [Tab variants](../packages/design-system/components/ui/tabs.tsx)

Pair status colour with the state in words. The shared wealth
[Status](../apps/web/app/components/wealth/shared/status.tsx) pill has
`neutral`, `good` and `warning` tones, each with a decorative dot. For budget
badges and indicators, use the
[wealth tone map](../apps/web/app/components/wealth/shared/visual-tones.ts) and
keep the label with the tone it describes. For example, Budget uses amber for
**Needs review** and **Above planned income**, blue for **Ready to plan**, and
green for **Balanced plan** and **Room in your plan**.
[Budget balance status](../apps/web/app/components/wealth/budget/balance-status.ts)

| Meaning                       | Colour role and treatment                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complete, healthy or positive | Kumo `text-kumo-success` and `bg-kumo-success-tint` are available. Use a named status when reporting the outcome of an action.                                |
| Needs attention               | Use a warning tone with an explanation or action. Kumo provides `text-kumo-warning` and `bg-kumo-warning-tint`.                                               |
| Failed or destructive         | Give errors a visible message and use destructive controls for actions such as deleting a record. Kumo provides `text-kumo-danger` and `bg-kumo-danger-tint`. |
| Informational or neutral      | Use explanatory text or a neutral badge. Kumo provides `text-kumo-info` and `bg-kumo-info-tint` for information that needs emphasis.                          |

The shared `destructive-foreground` resolves to the same red as `destructive` at
the web root. Check the foreground on any filled destructive control.
[Web stylesheet](../apps/web/app/styles.css)

A red debit amount is an outflow. Transaction rows retain the formatted sign and
place credits and debits in different columns on wide screens.
[Transaction rows](../apps/web/app/components/wealth/transactions/row.tsx)

## Typography and numbers

The root layout applies Inter to the body through `next/font`. The web
stylesheet sets Figtree for buttons with a sans-serif fallback, and the Kumo
button explicitly uses a semibold weight. `font-mono` in the web stylesheet
specifies a system monospace stack. The stylesheet also imports Typekit CSS.
[Font definitions](../packages/design-system/fonts/index.ts) ·
[Web stylesheet](../apps/web/app/styles.css) ·
[Kumo button](../packages/design-system/components/kumo/components/button/button.tsx)

| Utility     | Font size / default line height at a 16px root | Stash use                                                                                                             |
| ----------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `text-xs`   | 12px / 16px                                    | Badges and metric detail                                                                                              |
| `text-sm`   | 13px / ~15.3px                                 | Field labels and metric labels. Hints can add `leading-5` for wrapped text.                                           |
| `text-base` | 14px / 20px                                    | Standard Kumo button, workspace description and section title                                                         |
| `text-lg`   | 16px / 20px                                    | [Overview balance sheet](../apps/web/app/components/wealth/overview/balance-sheet.tsx) subtotals                      |
| `text-xl`   | 20px / 28px                                    | [Budget progress tiles](../apps/web/app/components/wealth/budget/progress-tiles.tsx) values                           |
| `text-2xl`  | 24px / 32px                                    | Workspace title and metric values, both with `leading-tight`                                                          |
| `text-3xl`  | 30px / 36px                                    | [Asset card summary](../apps/web/app/components/wealth/assets/asset-card-summary.tsx) value                           |
| `text-4xl`  | 36px / 40px                                    | [Net worth hero](../apps/web/app/components/wealth/overview/net-worth-hero.tsx) value below `sm`, with `leading-none` |

Use a semantic `h1` for the page and `h2` for its sections.
[Workspace](../apps/web/app/components/wealth/shared/workspace.tsx) renders a
bold `h1` when given a title.
[SectionTitle](../apps/web/app/components/wealth/shared/section.tsx) renders a
semibold `h2`. Keep labels in sentence case and use `tabular-nums` for
comparable numeric values, as in
[Metrics](../apps/web/app/components/wealth/shared/metrics.tsx) and transaction
amounts.

### Financial display

- Pass the record or report currency to `money` from
  [wealth formatting](../apps/web/lib/wealth/format.ts). It uses
  `Intl.NumberFormat` with `en-AU`, defaults to AUD when no currency is provided
  and returns **Not available** for missing or non-finite amounts. Keep
  unavailable amounts distinct from zero.
- Use compact values for an axis or a dense summary when needed. Retain the
  amount and currency in detail views and tooltips. Call out excluded currencies
  where users expect a total. The
  [Overview notice](../apps/web/app/components/wealth/overview/data-notice.tsx)
  names currencies excluded from the reporting-currency total.
  [Overview chart formats](../apps/web/app/components/wealth/overview/plots.tsx)
- Use `dateLabel` for the wealth date labels in the `en-AU` day, abbreviated
  month and year format. It displays **Not recorded** when a date is missing or
  cannot be parsed. Use the date and time utilities for surfaces that follow the
  user's date region, clock and week-start preferences.
  [Wealth formatting](../apps/web/lib/wealth/format.ts) ·
  [Date and time formatting](../apps/web/lib/dateFormat.ts)

## Layout, spacing and shape

The spacing unit is `0.25rem` (4px at a 16px root). The
[workspace container](../apps/web/app/components/wealth/shared/workspace-container.tsx)
caps content at `max-w-360` (90rem), with `px-4 sm:px-7` and `space-y-6`.
Workspace header actions wrap. Section headers use `px-4 py-3 sm:px-5` and their
content uses `p-4 sm:p-5`. Reuse these structures to keep related pages aligned.
[Shared stylesheet](../packages/design-system/styles/globals.css) ·
[Workspace sections](../apps/web/app/components/wealth/shared/section.tsx)

| Utility        | Radius at a 16px root | Example                                                                                          |
| -------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| `rounded-sm`   | 6px                   | Extra-small Kumo button                                                                          |
| `rounded-md`   | 8px                   | Small Kumo button                                                                                |
| `rounded-lg`   | 10px                  | Standard and large Kumo buttons, sections and metrics                                            |
| `rounded-xl`   | 14px                  | An overview chart tooltip                                                                        |
| `rounded-2xl`  | 18px                  | [Overview spending panel](../apps/web/app/components/wealth/overview/spending-panel.tsx) wrapper |
| `rounded-full` | Pill or circle        | Round icon button or status dot                                                                  |

The app sets `--radius: 0.625rem`. Use the component's radius first and the
scale above when composing a new surface.
[Web radius overrides](../apps/web/app/styles.css) ·
[Shared radius scale](../packages/design-system/styles/globals.css)

- The [shell](../apps/web/app/components/layout/index.tsx) places the sidebar
  alongside content at `md` and exposes a sidebar trigger below it. Keep the
  main column shrinkable and let the existing layout handle navigation.
- [Metrics](../apps/web/app/components/wealth/shared/metrics.tsx) uses a
  two-column grid below `lg` and a horizontal row from `lg`. Labels and values
  use a description list. Give an odd final item room to span both narrow
  columns.
- [RecordList](../apps/web/app/components/wealth/shared/record-list.tsx) shows
  labelled details below `xl` and aligns entries with desktop columns from `xl`.
  The
  [transaction list](../apps/web/app/components/wealth/transactions/table.tsx)
  moves to its wide column layout at the same breakpoint. Preserve the amount,
  date, account and row action when adapting dense content.

## Components and feedback

Reuse components from `@repo/design-system/components` and the app's wealth
primitives. Match the component family already used in the flow. The repository
directs new work to current components outside `components/ui/legacy`. Tabler is
the shadcn registry icon library and is used in portal navigation and actions.
Vendored Kumo also uses Phosphor and accepts React elements for button icons.
[Repository instructions](../AGENTS.md) ·
[Registry config](../apps/web/components.json) ·
[Kumo button](../packages/design-system/components/kumo/components/button/button.tsx)

| Pattern                         | Stash implementation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary and secondary actions   | The Kumo `Button` defaults to `secondary`. Use `primary` for the main action and `ghost` for quiet inline actions. A button with `shape="square"` or `shape="circle"` requires an `aria-label`. `loading` disables the button, sets `aria-busy` and substitutes a spinner for its icon. [Button source](../packages/design-system/components/kumo/components/button/button.tsx)                                                                                                                                                                                       |
| Form fields                     | Use the wealth field wrappers for record forms. The shared layout associates the label with the control and supplies a hint when present. `Field` connects the hint and error via `aria-describedby` and sets `aria-invalid` when validation fails. Retain the visible label while editing and put instructions beside the relevant field. [Field layout](../apps/web/app/components/wealth/forms/field-layout.tsx) · [Field](../apps/web/app/components/wealth/forms/field.tsx)                                                                                      |
| Menus, dialogs and confirmation | Use the shared [DropdownMenu](../packages/design-system/components/dropdown-menu.tsx), [Dialog](../packages/design-system/components/dialog.tsx) or [AlertDialog](../packages/design-system/components/alert-dialog.tsx) according to the interaction. Record forms use [EntryDialog](../apps/web/app/components/wealth/forms/entry-dialog.tsx) for a title, optional description, form errors, cancel and a pending submit state. Name the object and consequence of a destructive action. [Delete payee](../apps/web/app/components/wealth/payees/payee-dialog.tsx) |
| Tables and metrics              | Use [Table](../packages/design-system/components/ui/table.tsx) for tabular data, [RecordList](../apps/web/app/components/wealth/shared/record-list.tsx) for responsive record details and [Metrics](../apps/web/app/components/wealth/shared/metrics.tsx) for summary label/value pairs. Keep headers and amounts associated at every size.                                                                                                                                                                                                                           |
| Empty and loading states        | [EmptyState](../apps/web/app/components/wealth/shared/empty-state.tsx) has a title, description and optional action. [WorkspaceSkeleton](../apps/web/app/components/wealth/shared/workspace-skeleton.tsx) exposes a loading status. Give the empty state an action when users can add or connect the missing data. Reserve enough space for loaded charts and lists.                                                                                                                                                                                                  |
| Errors, cached data and toasts  | [LoadState](../apps/web/app/components/wealth/shared/load-state.tsx) pairs an initial error with a retry. Its `RefreshNotice` reports a failed refresh while retaining loaded data. Give important errors a place in the flow. The [design system provider](../packages/design-system/index.tsx) mounts Sonner toasts at the top right with rich colours.                                                                                                                                                                                                             |

For on/off settings, reuse the labelled Switch or Checkbox used by the
surrounding settings. The shared Switch uses a `primary` track when checked, an
`input` track when unchecked (`input/80` in dark mode) and changes the thumb's
position. The shared Checkbox uses a check mark as well as a `primary` fill when
checked. Both reduce opacity when disabled. Keep the reason for an unavailable
setting visible when the user can resolve it.
[Integrations settings](../apps/web/app/components/settings/application/integrations-panel.tsx)
· [Toggle row](../apps/web/app/components/settings/shared/toggle-row.tsx) ·
[Switch](../packages/design-system/components/ui/switch.tsx) ·
[Checkbox](../packages/design-system/components/ui/checkbox.tsx)

## Charts

Stash uses both Recharts and ECharts.
[Overview plots](../apps/web/app/components/wealth/overview/plots.tsx) use
Recharts with SVG colours such as `var(--series-accent)`.
[Bills cash flow](../apps/web/app/components/wealth/bills/cashflow-chart.tsx)
uses a shared ECharts bar chart. The
[ECharts colour adapter](../packages/design-system/components/evilcharts/ui/echarts-chart.tsx)
can resolve configured series colours and shared theme values from the DOM into
concrete renderer colours. Follow the wrapper's colour API when supplying a
series.

The web root currently resolves the following numbered chart tokens to the same
values in light and dark mode. Chart-specific series palettes can take
precedence, and chart chrome such as `--chart-grid` and `--chart-label` has
theme-specific values in the shared CSS.
[Web chart tokens](../apps/web/app/styles.css) ·
[Shared chart chrome](../packages/design-system/styles/globals.css)

| Token       | Web root value              |
| ----------- | --------------------------- |
| `--chart-1` | `oklch(0.646 0.222 41.116)` |
| `--chart-2` | `oklch(0.6 0.118 184.704)`  |
| `--chart-3` | `oklch(0.398 0.07 227.392)` |
| `--chart-4` | `oklch(0.828 0.189 84.429)` |
| `--chart-5` | `oklch(0.769 0.188 70.08)`  |

- **Time and emphasis.** The Overview net worth plot uses one blue line and a
  low-opacity wash. The pace comparison uses an accent and a muted comparison
  series. Retain that emphasis when a previous period is present.
  [Overview plots](../apps/web/app/components/wealth/overview/plots.tsx) ·
  [Overview palette](../apps/web/app/components/wealth/overview/palette.ts)
- **Categories and comparisons.** The Overview owned-asset palette assigns
  colours by category key so removing a category preserves the others' colours.
  Owing uses a neutral. Bills cash flow uses green for **Income** and blue for
  **Outgoings**, with a labelled legend. Treat these as meanings within the
  chart.
  [Overview palette](../apps/web/app/components/wealth/overview/palette.ts) ·
  [Bills cash flow](../apps/web/app/components/wealth/bills/cashflow-chart.tsx)
- **Labels and values.** Name the series and use line style, labels or values to
  distinguish them.
  [PlanningChart](../apps/web/app/components/wealth/planning/chart.tsx) uses
  solid and dashed strokes and points readers to the projection table for exact
  values. Use axis and grid colours that remain readable on the plot surface.
  Check labels at the narrow layout. Overview uses 12px tick labels and the
  Bills chart specifies 10px.

## Focus, contrast and motion

Use a visible keyboard focus indicator on every actionable element and keep it
clear of clipped containers. The
[interaction stylesheet](../apps/web/app/interaction.css) defines a 2px outline
with a 3px offset for its focus-visible targets and the input focus-within slot.
It uses `#114df7` in light and `#93b5ff` in dark. The portal
[skip link](../apps/web/app/components/layout/skip-link.tsx) targets the main
content, which has an inset focus outline. On coarse pointers, the stylesheet
gives specified buttons, sidebar controls and dialog or sheet close buttons a
44px minimum target in both dimensions. Keep icon-only actions labelled and test
keyboard, touch and hover states separately.

Use WCAG 2.2 AA to check the actual pair on its rendered surface. The minimum is
**4.5:1** for ordinary text and **3:1** for large text (at least 18pt, or 14pt
if bold). Use **3:1** against adjacent colours for visual information needed to
identify controls, their states, and meaningful graphics. Convey the same
meaning with a label, shape or pattern where colour carries information.
[Use of colour](https://www.w3.org/TR/WCAG22/#use-of-color) ·
[Text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum) ·
[Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)

These approximate ratios use Chromium's computed styles from the compiled web
stylesheet, rendered to sRGB swatches at full opacity on the named surface.
Check the actual component again when it adds a tint, opacity, hover style or
different backdrop.

| Pair                                          |   Light |    Dark |
| --------------------------------------------- | ------: | ------: |
| `foreground` on `background`                  | 19.90:1 | 16.42:1 |
| `muted-foreground` on `card`                  |  4.83:1 |  7.64:1 |
| `text-kumo-subtle` on `bg-kumo-tint`          |  4.35:1 |  6.27:1 |
| `text-kumo-link` on `bg-kumo-base`            |  8.82:1 |  7.03:1 |
| `primary-foreground` on `primary`             |  5.87:1 |  5.87:1 |
| White on `bg-kumo-brand`                      |  6.13:1 |  2.84:1 |
| `text-kumo-warning` on `bg-kumo-warning-tint` |  6.37:1 |  3.13:1 |
| `text-kumo-danger` on `bg-kumo-danger-tint`   |  5.27:1 |  3.47:1 |
| `text-kumo-info` on `bg-kumo-info-tint`       |  7.23:1 |  3.93:1 |
| App focus outline on `bg-kumo-base`           |  6.13:1 |  9.09:1 |

The light tinted surface needs a stronger foreground for ordinary supporting
text. The dark Kumo primary button and the three dark status-tint pairs above
also need a different text or fill pairing for ordinary text. Use the
measurements to choose a foreground and surface together.

Keep motion tied to feedback or a change of view. Kumo buttons use 150ms for
interaction transitions and gate press scaling behind `motion-safe:`. Workspace
section and panel entrances use 180ms for opacity and a small translation. Base
UI dialog and alert-dialog close styles use 120ms. The app's reduced-motion rule
shortens CSS animations and transitions to 0.01ms, removes their delays, stops
repetition after one iteration and switches scrolling to `auto`. Check reduced
motion separately for JavaScript-driven effects.
[Kumo button](../packages/design-system/components/kumo/components/button/button.tsx)
·
[Workspace motion](../apps/web/app/components/wealth/shared/workspace-motion.module.css)
· [Interaction styles](../apps/web/app/interaction.css)

## Colours outside the shared palette

- **Brand artwork.** Use the colours in the supplied Stash and provider artwork.
  For example, [Redbark](../packages/design-system/branding/redbark/) and
  [Stripe](../packages/design-system/branding/stripe/) have their own assets.
  Reuse [BankLogo](../apps/web/app/components/wealth/shared/bank-logo.tsx) and
  [BusinessLogo](../apps/web/app/components/wealth/shared/business-logo.tsx) for
  institution and merchant imagery, including their fallbacks.
- **Financial data.** Transaction category colour comes from the record and
  appears as a dot beside the badge label. Keep the label on the badge when the
  colour is missing.
  [Transaction rows](../apps/web/app/components/wealth/transactions/row.tsx)
- **Scoped palettes.** Sign-in and setup illustration colours belong to the mesh
  gradient. Overview keeps its categorical fills and time-series colours in a
  local palette. Bills cash flow passes theme-specific colour values to ECharts.
  Keep comparable literals together with the surface or renderer that uses them
  and check each theme.
  [Mesh gradient](../apps/web/app/components/setup/background/gradient.tsx) ·
  [Overview palette](../apps/web/app/components/wealth/overview/palette.ts) ·
  [Bills cash flow](../apps/web/app/components/wealth/bills/cashflow-chart.tsx)

## Interface copy

Use plain, sentence-case labels and follow the app's Australian English wording,
such as **Colour theme**. Start actions with a verb and name the object when it
helps, as in **Delete payee**. In confirmation copy, state what happens to the
record and its history.
[Colour theme preference](../apps/web/app/components/settings/preferences/theme-preference.tsx)
· [Delete payee](../apps/web/app/components/wealth/payees/payee-dialog.tsx) ·
[Archive asset](../apps/web/app/components/wealth/assets/archive-asset.tsx)

Say what data is missing or stale and how the user can recover. Use **Preparing
chart…** while a plot loads and **Retry update** when a refresh fails. Keep
explanatory copy where it tells the reader what to do or which data a total
includes. Use made-up names, balances and transactions in examples and
screenshots.
[Chart loading](../apps/web/app/components/wealth/overview/charts.tsx) ·
[Refresh notice](../apps/web/app/components/wealth/shared/load-state.tsx) ·
[Contributing](../CONTRIBUTING.md#pull-requests)
