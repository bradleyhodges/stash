# Component boundaries implementation plan

**Goal:** Replace large page views and broad client entry points with discoverable page folders, focused components, and server composition around interactive islands.

**Architecture:** Keep existing authenticated API reads and React Query cache behavior. Server page components own static workspace headings and explanatory content; client controllers own queries, pagination, filters and mutations. Pass server-rendered content through ReactNode slots when interactive state needs to surround it.

**Scope:** Work directly on `master`, as requested. Preserve the existing visual language, financial rules, stored data and unfinished budget-tab direction. No new dependencies or schema changes.

## Baseline

- Starting commit: `6843b39` (`feat(apps/web): start work on new budget layout`). Working tree clean.
- `pnpm --filter web typecheck`: passed.
- `pnpm --filter web test`: 332 unit tests passed, one skipped; 97 component tests passed. Property-cover suite failed environment validation.
- Running property-cover with the local environment and pnpm's dependency lookup path reaches four tests: two pass and two fail with `Missing file picker`. Track this existing failure separately.
- Accounts, assets, investments and budget views each exceed 500 nonblank lines. Notification administration exceeds 780. Shared `form.tsx` exceeds 750.
- `workspace.tsx` marks all layout primitives as client components. Bills imports a dialog from the complete Budget view. Similar mixed presentation/form modules exist in assets and investments.

## Stages

- [x] Shared composition and accounts. Introduce individually importable workspace, section, feedback, metrics and help primitives. Implement `Section`, `SectionTitle`, `SectionContent` with native props and arbitrary children. Split account query ownership, filters, grouped list and rows under `wealth/accounts`. Preserve currency preference, linked-record seeking and refresh behavior. Verify filter/reset/collapse/help and loading/error paths.
- [x] Budget and bills. Consolidate budget modules into `wealth/budget`, separate forms, allocation forms, plan filters, rows and table; preserve the new tabs/aside structure. Separate bills calendar, recurring list and suggestion decisions under `wealth/bills`. Import the budget dialog directly. Remove duplicate Budget workspace headings. Keep financial formulas in existing domain modules.
- [x] Assets and portfolio records. Move asset components under `wealth/assets`, break out asset and valuation dialogs, finance fields and lists. Split investments, liabilities, super and goals into their own folders with focused forms, tables/cards and server page wrappers. Preserve mutation commands and pagination.
- [x] Transactions, overview and planning. Group transactions and rules separately; isolate transaction row/merchant rendering. Group shared cash-flow charts independently of page views. Split planning calculators by input/results responsibilities and retain calculation libraries. Keep history and overview orchestration small.
- [x] Income, settings and shared forms. Split income tab panels and forms into logical subfolders. Separate notification application/provider/user settings panels and controllers. Extract shared form fields, dialog, layout and parsing utilities with direct imports. Move client settings interactions out of route files.
- [x] Integration and maintainer guidance. Remove obsolete internal view entry points once all consumers use direct paths. Document folder ownership and composition patterns. Run type checking, relevant unit/component suites, formatting and production build. Exercise local browser interactions and check server/client build manifests. Commit every coherent stage.

## Verification constraints

Component extraction does not automatically reduce JavaScript: imports beneath `use client` remain in the client graph. Claims about server rendering must be backed by actual composition and build evidence. Do not claim faster hot reload without a measured comparison.

Review each stage for requirements first and code quality second. Do not manufacture financial records or send notifications during browser verification. Existing tests can exercise mutations using their established mocks.

## Completed stage evidence

- `6a6cc0a`: shared composition and Accounts. 47 focused tests passed; independent source review found no actionable issues.
- `b43d26b`: shared form modules and server-composed Preferences. Form runtime declarations preserve the original behavior; 12 form component tests passed. This also removes the invalid combination of a client route and exported metadata from Preferences.
- `485cfd7`: asset collections and workflows. 17 asset/property component tests passed. The existing cover-photo picker failure is fixed, with selection, replacement, removal and format/size coverage.
- `78f0417`: Budget, Bills and Goals. 10 focused tests passed. One budget-plan subscription serves both tabs and the aside. Removed the unsupported hard-coded spending-status badge.
- `4aa6473`: Investments, Liabilities, Super and History. 12 collection/tab tests passed. Financial calculations, currency boundaries and mutation behavior remain in the existing domain layer.

- `5a17ce5`: Income tabs, employment/rental fields, matching rules, receipts and Stripe. Six focused tests passed, including full employment payload preservation.
- `d1238a1`: Application and notification settings, provider panels and digest preview. Fourteen focused tests passed. An independent review also reran all 20 Income and Settings tests successfully.
- `f2fb52a`: Planning calculators, scenario state and result panels. Nineteen component/route tests and 51 finance tests passed across targeted runs. Independent review caught and fixed a recursive route wrapper; a direct route regression test now covers it.
- `d467a74`: Transactions, Rules, Overview and Cash Flow. Independent review reran 26 component tests and eight URL-state tests successfully. Cached refresh errors remain visible beside saved data.

Integrated TypeScript checks passed between these stages. Errors observed while other feature files were being moved are not treated as final build or type-check results. Final verification follows the completed integration.

## Final integrated verification

- Unit suite: `node node_modules/vitest/vitest.mjs run` from `apps/web`: 340 passed, one skipped.
- Component suite: with `NODE_PATH` pointing to the workspace's `node_modules/.pnpm/node_modules`, `node --env-file=.env node_modules/vitest/vitest.mjs run --config vitest.components.config.mts`: 166 passed across 27 files. Unit API tests use their own mocked environment; do not load the local application environment into that unit command.
- `pnpm --filter web typecheck`: passed.
- `STASH_NEXT_DIST_DIR=.next-component-refactor pnpm --filter web exec next build` (environment assignment adapted for PowerShell): passed, including compilation, TypeScript, page generation and route collection. Only the metadata-base configuration warning remains. The direct Next command intentionally avoids the unrelated image-optimization prebuild task.
- Scoped Biome checks and `git diff --check`: passed. No package, schema or financial calculation changes were needed.
- Five architecture checks cover reserved routing filenames, server route composition, transitive client reachability, runtime cycles and type-only import handling.

The production build exposed component files named `page.tsx` as accidental routes. Budget and Goals now use `budget-page.tsx` and `goals-page.tsx`; form layout and scenario error modules also avoid reserved Next.js filenames. A regression guard prevents this throughout the component tree.

The generated 28 client-reference manifests contain no feature `*-page.tsx` or shared Workspace boundary. The generated route manifest contains no `/components/` routes. Accounts' client boundaries are its provider, content controller and refresh action. Its long static page description occurs in a server chunk and is absent from all browser JavaScript chunks. The import-graph guard also checks transitive client reachability; a missing client-reference entry alone would not prove that a helper stayed out of a client bundle.

## Browser evidence

Used the existing authenticated local app with read-only navigation and reversible UI state:

- Accounts search, empty results, reset and help open/close.
- Both Budget tabs, linked plan records, empty filter results and reset. At the mobile viewport, the document width and scroll width both measured 375 pixels; no page-level horizontal overflow.
- Employment create dialog opens with its field groups and cancels; the property photo dialog exposes its picker and cancels.
- Planning route, calculator tabs and FIRE results. Fixed React slot-key warnings observed in real server/client composition; subsequent checks were clear.
- Dashboard panels load; Transactions search persists in the URL, shows empty results, and resets; the Rules create dialog opens and cancels.
- Bills, Goals, Investments, Liabilities, Super, History, Vehicles and Other Assets route headings render without new runtime errors during the smoke pass.
- Notification channel tabs, loaded digest preview, application settings and provider tabs render. No notifications sent, settings saved, photos uploaded or financial records changed.
- Reset the temporary viewport override.

These checks verify behavior and actual server composition. They do not establish a quantified reduction in bundle size or hot-reload time; no such performance claim is made.
