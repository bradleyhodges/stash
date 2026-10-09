# Components

`ui/` contains the supplied shadcn Base UI sources. Keep application customisations
in the sibling extension files, and import components from
`@repo/design-system/components/<name>` in application code.

Every one of the 55 components that had a supplied replacement has an extension
entry point. Unmodified extensions re-export the complete upstream API. Components
without a supplied replacement, including `sonner`, `form`, `stepper`, `timeline`
and the separate Coss components, remain in place.

## Updating shadcn

Run `pnpm bump-ui`. The CLI updates the base sources; the follow-up import
normalizer routes nested components through existing extensions. This is important
for buttons inside dialogs, calendars, carousels and input groups: otherwise an
upstream update would bypass application haptics. If running the CLI directly,
also run `node scripts/shadcn/normalize-imports.mjs` afterwards.

Only import-path normalization and repository formatting are applied to the base
sources. There is no dependency on the former `shadcn-ui-latest` staging folder.

## Application extensions

- Button: existing haptic defaults, explicit `data-haptic` overrides, rounded
  corners, semibold weight and reduced-motion-aware press scaling. Variant styles
  and sizes come from shadcn; removed custom variants are not recreated.
- Checkbox, switch, radio items, select items, slider, tab triggers, toggles,
  toggle-group items, sheet triggers and alert-dialog triggers retain their
  feedback markers. The web app's existing feedback bridge handles vibration.
- Input and select retain the application form appearances, error border
  treatments and select arrow rotation. Table extensions retain edge spacing,
  row treatments and linked cells. Textareas keep the mobile font-size treatment.
- Accordion bridges Base UI's measured panel height to the existing animation
  keyframes and retains rotating chevrons. Sheets retain full-distance slide
  transitions. Scalar sliders are normalized to one thumb while preserving
  scalar callback values.
- Alert-dialog actions retain close-on-click. Calling `preventDefault()` in the
  action handler keeps the dialog open, including for asynchronous confirmation.
- Popovers retain a separate non-interactive `PopoverAnchor` via Base UI
  positioning. Scroll areas retain their viewport class and data attributes.
- Toasts retain positional and anchored provider APIs and manager names, while
  also exporting all of the new shadcn toast primitives. The unmodified upstream
  provider is available directly from `ui/toast`; the extension `ToastProvider`
  continues to include a viewport as it did before.

The old composed personal avatar is now `user-avatar.tsx`, and the custom SVG
spinner is `animated-spinner.tsx`. Their existing implementations remain available;
`avatar.tsx` and `spinner.tsx` expose the matching shadcn component APIs.

## API cutover

Consumers use Base UI composition (`render` instead of Radix `asChild`) and Base
UI state props. Accordion and toggle-group values are arrays. Selects should
provide `items` for labels before opening. Existing web application consumers were
updated and type-checked; this is not a general Radix compatibility layer.

All former named exports are retained. `NavigationMenuViewport` is a deprecated
alias for `NavigationMenuPositioner`, which includes the popup and viewport. The
upstream root already renders its positioner; do not add a second one to it.

## Validation

- `pnpm --filter @repo/design-system typecheck`
- `pnpm --filter web typecheck`
- `pnpm --filter @repo/design-system test`
- `pnpm --filter web test` (includes component interaction tests)
- `node --test scripts/shadcn/normalize-imports.test.mjs`

The interaction suite runs in jsdom. Device vibration and visual appearance still
need a browser/device check; DOM tests do not validate rendered CSS or hardware.
