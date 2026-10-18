# React Doctor source review, 18 October 2026

## Scope

Reviewed the next 20 error locations in application source from the preceding full scan, in report order. Generated `.next-design-review` security alerts remain tracked in `react-doctor-security-review.md` and were not counted again. No broad complexity or component-export migration was attempted. Neither rules nor paths were suppressed.

Fetched the canonical recipes with `Cache-Control: no-cache` for `aria-role`, `no-ref-current-in-render`, `effect-needs-cleanup`, `motion-imperative-animation-in-render`, `no-hydration-branch-on-browser-global`, and `no-impure-state-updater`. Their published rule-set metadata remains 0.9.3; scans used React Doctor 0.9.18. Also checked current React documentation through Context7 for committed effects, pure state updates, and server snapshots.

The new baseline JSON has schemaVersion 3 and ok=true. All 11 selected workspace projects report complete=true, with no skipped checks. No selected occurrence supplies a fixGroupId. Related callback writes and animation edges were handled together rather than treated as independent rewrites.

## Findings and human impact

Locations below refer to the baseline, before edits.

| # | File and line | Problem and practical severity | Outcome |
| --- | --- | --- | --- |
| 1 | `apps/web/app/components/wealth/forms/entry-dialog.tsx:65` | `fieldset` is not an ARIA role. Assistive technology cannot interpret the claimed grouping. Accessibility defect; saving and disabled behavior are preserved. | Fixed with the standard `group` role; removed the obsolete lint exception. |
| 2 | `apps/web/lib/navigation/use-dialog-url.ts:36` | A render that React abandons could replace callbacks used by the still-visible dialog. Correctness risk during concurrent rendering. | Callback references update in a layout effect after commit. |
| 3–5 | `apps/web/lib/wealth/use-unsaved-changes.ts:261,263,265` | An abandoned render could change draft checks or navigation blockers before the visible form changes. Potential data-loss risk if navigation proceeds without the right guard. | All three references update together after commit. A suspended-render regression test preserves the committed draft warning. |
| 6 | `packages/design-system/components/blocks/e-signature.tsx:133` | Scanner claims an uncleaned subscription. Its async setup checks cancellation; returned teardown cancels the frame, disconnects the observer, and calls SignaturePad.off(), releasing pad input listeners and dropping the owned instance. | Rejected: valid resource-owner teardown. No change. |
| 7 | `packages/design-system/components/evilcharts/charts/echarts-bar-chart.tsx:1882` | Scanner claims chart subscriptions leak. Teardown removes overlay handlers, disconnects both observers, cancels the animation frame, and disposes the chart that owns the remaining subscriptions. | Rejected: chart disposal releases the owner. No change. |
| 8–9 | `packages/design-system/components/evilcharts/ui/evil-brush.tsx:393,394` | Rendering directly changes live animation values. A render React abandons can still move the visible brush. Visual correctness risk during dragging or controlled updates. | Both targets update together in an effect after commit; initial values are preserved. |
| 10 | `packages/design-system/components/extend/document-color-picker.tsx:774` | EyeDropper availability can add a button on the first client render that was absent in server HTML. Potential hydration mismatch on supporting browsers. | Browser capability uses a false server/initial-hydration snapshot, then updates after hydration. |
| 11 | `packages/design-system/components/extend/pdf-editor-dialogs.tsx:317` | Clipboard support changes the rendered controls based on browser globals. Actual exposure is limited by the initially closed dialog, but the underlying render branch is unsafe for server-visible use. | Uses the same consistent capability snapshot as the color picker. |
| 12 | `packages/design-system/components/extend/pdf-editor-panels.tsx:736` | A selection updater writes the shift-selection anchor. React may replay the updater, affecting later selection. PDF selection correctness risk. | Capture and update the anchor in the click handler; the queued state calculation is pure. |
| 13 | `packages/design-system/components/extend/pdf-viewer.tsx:2207` | A replayable updater changes shared selection references. Rotation or range selection could observe selection from replayed work. PDF operation correctness risk. | The event computes and records one next selection, then queues that value. Consecutive events still use the latest recorded selection. |
| 14 | `packages/design-system/components/kumo/components/chart/EChart.tsx:277` | Scanner claims event wrappers are never removed. The returned cleanup iterates exactly the registered event set and removes each stable wrapper from the same chart instance. | Rejected: matching cleanup already exists. No change. |
| 15 | `packages/design-system/components/tag-input.tsx:66` | An abandoned controlled render can replace the tag list used by the active widget. Tags could be lost or restored incorrectly on the next edit. | Sync external values after commit while preserving immediate event-time updates. Existing tag interaction tests pass. |
| 16 | `packages/design-system/components/time/use-ticking-label.ts:43` | A pending timer can call a callback from an abandoned render and show the wrong label. Display correctness risk. | Callback updates after commit. Regression test suspends an update and checks the old callback remains active. |
| 17 | `packages/design-system/components/time/use-ticking-label.ts:47` | Scanner claims the timer/listener leaks, but cleanup already clears the timeout and removes the named visibility handler. | Rejected: valid cleanup, also verified by dispatching visibilitychange and advancing pending timers after unmount. |
| 18 | `packages/design-system/components/ui/carousel.tsx:95` | Both select and reInit listeners are registered, but only select is removed. Old handlers can survive reinitialization or component teardown. Bounded lifecycle leak and stale-update risk. | Cleanup removes both exact handler references. StrictMode mount/unmount test checks both listener sets are empty. |
| 19 | `packages/design-system/components/ui/map.tsx:270` | An external map event could call a viewport callback from an uncommitted render. Map synchronization correctness risk. | Update the callback reference after commit. |
| 20 | `packages/design-system/components/ui/map.tsx:484` | Marker events can similarly read uncommitted click/drag callbacks. Interaction correctness risk. | Commit the callback group in a layout effect. Other map findings remain for follow-up. |

## Validation

- Full baseline and post-change scans: `npx --yes react-doctor@latest --verbose --yes --json --json-out <temporary-report.json>` from the repository root, resolved to 0.9.18.
- Baseline: 546 findings (70 errors, 476 warnings), score 41/100.
- Post-change source scan: 522 findings (54 errors, 468 warnings), score 42/100. All 16 confirmed target errors disappeared. Four rejected cleanup alerts remain visible. Eight additional warnings cleared from the same edits (seven state-updater warnings and one complexity warning); no migration was performed to chase them.
- Compared per-project, per-file, per-rule diagnostic counts: no increases. Both scans were unfiltered full workspace scans.
- Separate regression scan: `npx --yes react-doctor@latest --verbose --yes --scope changed --base HEAD --include-untracked --json --json-out <temporary-report.json>` completed with zero new errors or warnings and exit 0. Its scope differs from the full scan, so its score is not compared.
- Focused web component tests: 29 tests across six files passed, covering dialog history, unsaved navigation, tags, browser-capability hydration, ticking-label concurrency/teardown, and carousel subscription ownership. New tests use the actual React renderer, including suspended renders and StrictMode, rather than matching source text.
- Design-system unit suite: 31 tests passed before and after the changes.
- Design-system typecheck is blocked by the unchanged `csv-viewer.tsx:45` stylesheet import declaration error (TS2882), observed both before and after this pass.
- Web typecheck is blocked by errors in existing asset/liability test fixtures and Sentry integration. No successful full typecheck is claimed.
- Biome formatting was applied only to touched files. Full lint for those files still reports existing accessibility errors and image-element warnings in the PDF components; those lines were not changed. No clean whole-file lint result is claimed.
- `git diff --check` passed. No production build, live map interaction, full PDF editing session, or real assistive-technology audit was performed; browser-level PDF selection and map behavior remain verification limits.

## Follow-up

Stop this pass at the 20 selected error locations. The remaining source errors include browser-global access in map construction, three more map callback references, map cleanup, and file-upload updater side effects. Review the generated environment alerts against their server/browser boundary separately. Complexity and component-export migrations still need a representative fix and code-owner approval before broader changes.
