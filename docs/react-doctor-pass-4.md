# React Doctor completion pass — 18 October 2026

## Result

Reviewed every one of the **441 starting diagnostic occurrences**. There are **439 review tasks** after honoring the two supplied `fixGroupId` groups. Outcomes by occurrence: **242 fixed, 187 rejected with evidence, 12 observations, zero unreviewed or deferred**. Grouped outcomes: 242 fixed tasks, 185 rejected tasks, 12 observations. Repeated sites were handled through shared root causes rather than duplicate rewrites.

The final real, uncached React Doctor 0.9.18 scan reports **194 diagnostics: 50 errors and 144 warnings**, down from 441. Score moved from **43 to 45**. All 11 workspace projects completed, with no skipped checks. Exit status remains 1. **This is not a clean scan**: documented exceptions and detector limitations remain visible. No rules, severities, paths, generated artifacts or diagnostic configuration were suppressed or removed.

The machine-readable review in `react-doctor-pass-4.json` contains every original ID, actual fix group, outcome, evidence, canonical recipe link and plain-language explanation. It also annotates every final diagnostic, including new detector matches introduced by legitimate extraction. `react-doctor-pass-4-scan.json` preserves the actual full scan. The scan read the working tree; the same production contents were subsequently committed.

| Rule family                     | Starting occurrences | Final occurrences |
| ------------------------------- | -------------------: | ----------------: |
| High control-flow complexity    |                   55 |                 0 |
| Oversized components            |                   28 |                 1 |
| Mixed helper/component exports  |                   83 |                 2 |
| Repeated JSX structures         |                    9 |                 0 |
| Full animation imports          |                   11 |                 0 |
| Locale-dependent render markers |                    2 |                 0 |
| Animate every CSS property      |                   17 |                 0 |

## What changed and why it matters

| Area                                | Problem in plain language and seriousness                                                                                                                                                                                                           | Correction and evidence                                                                                                                                                                                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document source ownership           | A file opened earlier could finish after a replacement and update the current screen, report a stale failure, or retain an unused document. This is a real reliability problem: users can see the wrong file or get misleading loading/error state. | Shared cancellable DOCX/XLSX byte sources; source-keyed PDF viewer sessions; requested-document identity gate; PDF editor SDK session cleanup. Late callbacks cannot publish to a replacement session and owned document IDs close on cleanup. Session, cancellation and error tests pass.              |
| Matching forms                      | Existing keyword chips could still fail required validation. Users could not clear all previously saved examples, and an unavailable saved payment had no removal checkbox. These blocked real editing workflows.                                   | Controlled keyword value, reachable empty-selection submission, and an actual checkbox for removing unavailable records. All 18 matching interaction tests pass.                                                                                                                                        |
| PDF choice rows and generic options | Position-based identities can attach a draft or selection to the wrong row after deletion or reordering, including duplicate labels. This can cause users to edit the wrong option.                                                                 | Durable row identities and value/identity-based select keys; duplicate-label, deletion and Base UI interaction coverage.                                                                                                                                                                                |
| Thumbnail memory and animation      | Cached temporary image addresses can keep files alive or become invalid for callers; pending reveal frames can outlive their source. Long sessions can waste memory or show stale preview state.                                                    | Bounded 128-entry durable thumbnail cache and explicit reveal-frame cancellation. Tests cover eviction, byte encoding, source replacement, failure and unmount.                                                                                                                                         |
| Large editors and shared helpers    | Large components and repeated markup made changes difficult to review and reload safely. These are primarily maintenance risks; a warning alone did not establish a broken page.                                                                    | Focused editor fields, document views, renderer lifecycles, command adapters, model/context/helper modules and shared SVG/scroll/asset summaries. Existing public import paths, compound chart markers and singleton identities remain supported. Original pre-existing variant modules were preserved. |
| Lookup and formatter work           | Repeated formatter construction and unnecessary sequential reads can slow large forms and tables. These are performance opportunities, not claims of a specific customer delay.                                                                     | Reused static/per-currency/per-zone formatters; bounded transaction lookup batches share a four-request budget with enrichment. Current time is still formatted on each render, preserving daylight-saving changes.                                                                                     |
| Calendar and animation details      | Locale-dependent calendar identity can produce different server/client markup. Unnecessary layers and broad transitions spend rendering work without helping the interaction.                                                                       | Local civil-day marker shared by both calendar APIs, lightweight animation components with the required features, scoped transitions and removal of an idle copy-button layer hint. Visible date labels and interaction behavior remain intact.                                                         |

Selected measurements use actual algorithms and representative bounded inputs, not live customer latency:

- Valid editor membership workload: 15,259 ms to 736 ms for 1,000 evaluations, including index construction.
- Reporting-date formatting: 562 ms to 11.7 ms for 10,000 calls.
- Currency precision lookup: 195 ms to 0.83 ms for 12,000 calls; supported-currency parity checks pass.
- Timezone field: 583 ms to 82 ms over 20 renders, with identical offset parts and 8,360 formatter constructions reduced to 418. Displayed offsets still use a fresh date.
- A proposed PDF flag Set conversion was rejected: exactly three flag controls over 1,000 selected one-flag annotations took 20.78 ms with arrays versus 283.11 ms with eagerly constructed Sets over 10,000 evaluations. Short-circuiting matters. Likewise, the actual Redbark schema-generator Set candidate was slower. These are evidence-backed exceptions rather than broad automatic migrations.

## Why 194 diagnostics remain

**98 are generated security artifact matches.** Every reported artifact was read again and hashed. The 32 environment matches are all server output: each of the 16 JavaScript sites maps to `packages/database/transaction.ts:18`, an unsubstituted runtime database-setting read in a server-only module; the other 16 are corresponding source maps. The other 66 retain their verified source-mapped assessments: format markers and documentation are not credentials, an unsigned-token encoder is not a session verifier, and non-secret animation/query/trace identifiers are not authentication tokens. Authentication regression tests reject unsigned and wrong-key tokens. A real exposed credential would require removal and rotation; these matches do not establish that exposure. See `react-doctor-security-review.md` and `react-doctor-pass-4-artifacts.json`.

**96 are source matches with recorded evidence or explicit observations.** Examples include:

- Five cleanup errors: observers, timers and third-party painters already have owners that cancel, disconnect or dispose them. Resource and StrictMode tests exercise the relevant lifetimes.
- Four browser-global errors: the map parent renders marker/popup children only after its client-created map instance exists. The supported API therefore prevents those DOM initializers from running during server rendering.
- External widget and asynchronous parser notifications: these observe real scrolling, virtualized viewport windows or completed imports. Moving them only into click handlers would stop other valid navigation or loading paths from updating the screen.
- Temporary file URLs released by helper-to-owner cleanup; the detector does not follow that ownership across helpers.
- Required serial transaction or mutable PDF operations, static one-shot email lists, bounded small arrays, JSON serialization contracts, intentional saved drafts, and native validation or editor focus boundaries.
- Two remaining mixed-export matches identify actual Base UI `useRender`/hook components, not exported utility functions.
- The PDF editor's main function is now 418 lines of explicit typed composition, down from roughly 1,995 lines. Editing, SDK events, document/session operations, keyboard commands, page operations, tool modes, context assembly and views have separate owners. The remaining line-count warning is an observation about assembly size; it is neither claimed cleared nor hidden through formatting or renaming.
- Dynamic formatter constructors now live behind appropriate caches or memoization. The repeated-work root cause is fixed even where the constructor detector still fires.
- Always-visible chart imports and other workload-dependent performance suggestions remain observations where no production bundle/service evidence establishes a useful alternative. No invented bundle savings or live-service gains are claimed.

The full ledger gives the occurrence-specific reason for every remaining match. The scanner's 50 errors consist of 41 rejected artifact-security matches, five cleanup matches and four map browser-global matches. No application vulnerability was established by these matches; this does not constitute a deployed security audit.

## Validation

Final combined checks passed:

- 27 affected component suites: **211 tests passed**, including all 42 Budget editor tests, all 18 matching tests, settings validation, document lifetimes, chart remount/replacement, keyboard and selection behavior, and public wrapper identities.
- Web domain, transaction lookup and notification suites: **131 tests passed**.
- Shared design-system utility suite: **31 tests passed**.
- Installed authentication decoder: **3 tests passed**.
- Database reporting date and exhaustive currency parity: **2 tests passed**; the Budget editor schema/matcher assertion script also passed.
- **378 framework-reported tests passed in these final checks.** The earlier React Email before/after comparison also confirmed byte-identical HTML and plain text for digest, non-digest and wealth-summary fixtures.
- Design-system and email TypeScript checks passed. Staged diff whitespace checks passed before each coherent commit.
- `npx --yes react-doctor@latest --verbose --yes --no-cache --json --json-out <temp report>` completed all 11 projects and produced the preserved 194-diagnostic report.

The full web TypeScript check was run and remains blocked by existing vehicle-image/liability-performance fixture errors and incompatible Sentry SDK/config APIs. No changed production-file or new-test errors remain. The database package check remains blocked by existing holiday/suburb compiler schema errors. A production build, deployed auth audit and full browser PDF/DOCX/XLSX smoke test were not completed. Chart lifetime tests use mocked painters; populated drawing, hover/brush and visual animation were not browser-tested. Independent source reviews found no actionable regression in the focused chart/core and web/batching changes, subject to those limits.

Some older matching and Budget component assertions described pre-existing labels, decimal formatting and placeholder/layout ordering. They were refreshed against the verified existing UI while retaining totals, prefills, pending, cancellation and submission expectations. Real defects exposed by those tests were fixed rather than changing expected business outcomes.

## Commits and scope

Thirteen coherent implementation/test commits were created before this report, from `096b44e` through `f18a208`. They cover chart/control boundaries, database membership/formatter reuse, explicit exports/toast identity, Kumo option policies, email digest composition, matching reliability, viewer sessions, web editor decomposition, settings validation, bounded transaction lookups, animation/calendar details, document ownership and test isolation. The exact Conventional Commit subjects are available in Git history.

No production dependencies or database schemas were changed. Generated scan artifacts were not edited. Concurrent edits in `.vscode/extensions.json` and `packages/design-system/styles/globals.css` were preserved and excluded from every task commit.

## Follow-up boundaries

There are no unreviewed or deferred items from this pass. Restoring the unrelated full web/database typechecks and running real browser document/chart smoke tests would strengthen release confidence. Any attempt to make the numerical scanner result zero should first correct its evidenced false positives upstream or explicitly revisit the documented design observations; deleting generated files, disabling rules or breaking existing widget/public APIs would not fix these root causes.
