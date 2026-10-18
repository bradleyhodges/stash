# Biome review — 18 October 2026

Reviewed all 94 findings in the supplied scan with Biome 2.5.15. The report folder currently contains `latest.json`, rather than separate timestamped/per-finding files. The [item ledger](biome-review-2026-10-18.json) preserves every original finding, location, disposition, and explanation.

33 findings cleared. 61 remain visible and were reviewed without code changes. No lint rules, severities, scan paths, or inline suppressions were changed.

## Changes and impact

- Chart CSS now uses React style text children instead of raw HTML. Current colors are authored configuration, so this is defensive hardening rather than evidence of an exploited attack. A regression test verifies ordinary CSS is unchanged and a closing-style string cannot insert a script into server-rendered markup.
- PDF edit/reply composers now honor their requested focus. Previously users had to click the text box before typing. Tests cover focus, click isolation from the surrounding comment card, and Escape cancellation.
- PDF tool defaults are indexed only when a tool exists. Missing document IDs use an explicit fallback. These clarify guards rather than demonstrate a reproducible user crash.
- Removed uncalled budget helper components and unused destructured inputs, retaining public prop/argument types for compatibility. Active budget actions remain. Removed adjacent obsolete commented-out implementations and decorative comment separators under antislop-code. Arcjet enforcement was already commented out; this pass does not enable or change that policy.
- Explicit side-effect callback blocks preserve execution order and ignore the same return values. Test buttons use `type="button"`; a chart test supplies its child using JSX.
- Deleted an empty merchant example file that no generator consumes. The documented contribution format uses YAML plus optional artwork; no replacement example data was invented.
- Removed obsolete `enable-background` declarations from three Stripe SVGs. Rasterized before/after PNG buffers are identical for all three.
- Matched the Biome schema URL to the installed CLI. Declared `IMAGE_OPTIMIZER_SKIP` as a build cache input: merchant builds and app prebuilds invoke image optimization, so changing the setting must change the build hash.

## Reviewed without change

| Findings | Assessment |
| --- | --- |
| 29 SVG titles | Standalone image assets; accessible names belong to the consuming image/logo, while favicons and drawing fragments do not need individual announcements. Unused assets have no current user-facing role. |
| 12 keyboard/static-element diagnostics | Thumbnail listboxes own keyboard focus and active-descendant navigation. Comment wrappers only stop bubbling. The editor root delegates shortcuts; the workbook wrapper dismisses a pointer preview. Adding button roles or duplicate handlers would misrepresent those elements. |
| 7 native images | Runtime document captures, signatures, and transient/private previews need native image URLs and sizing. |
| 7 calendar selector warnings | Today excludes selected/outside states; selected/range styling has deliberate priority. RTL transform and disabled opacity affect separate properties. Static cascade review found no required ordering change. |
| 4 environment diagnostics | Historical standalone Stripe probes do not participate in Turbo task caching. |
| 1 selection rectangle key | Stateless, noninteractive rectangles are recreated from geometry; the index distinguishes duplicate geometries and cannot move input state or focus. |
| 1 cookie assignment | Encoded, non-secret time-zone preference uses a bounded lifetime, SameSite=Lax, and Secure on HTTPS. Client-side persistence supports the next server render. |

## Verification

- `pnpm lint:biome`: 94 → 61 findings; errors 25 → 12, warnings 68 → 49, infos 1 → 0. The remaining diagnostics match reviewed entries by file, rule, message, and count; current IDs and locations are recorded in the ledger. The wrapper reports successful scanning with exit 0 even when diagnostics remain; this is not a clean lint result.
- Focused component suite: five files, 16 tests passed, including new focus and chart markup regressions, chart lifecycle, thumbnail behavior, and payoff actions.
- Budget-plan unit suite: 22 tests passed. The combined invocation also named the CSRF helper file, but the configured include pattern excludes that file; no CSRF test success is claimed.
- Three Stripe SVGs: identical rendered PNG buffers before and after.
- Actual Turbo 2.11.7 dry runs using the repository configuration in an isolated two-package workspace: `IMAGE_OPTIMIZER_SKIP=0` hash `ea9d4f4e02c1e8d0`, value `1` hash `458ba00b678731d8`; declared build input confirmed. This verifies the cache configuration, not a production build.
- Design-system type check attempted; blocked by missing packages including signature_pad, @dnd-kit/core, @extend-ai/react-docx, radix-ui, and others. No full type-check success is claimed.
- Repository Turbo dry run attempted; blocked because apps/pro and apps/api both identify as package `api`. Unrelated workspace/dependency edits were preserved.
- Biome formatting and Git whitespace checks completed for this pass.

A full build and type check remain unverified until the independent dependency/workspace issues are resolved. The retained diagnostics remain visible for future tool review; this pass does not hide them or certify the whole repository as lint-clean.
