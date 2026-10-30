# First-run recovery HTTP and existing setup UI — 2026-10-30

Implemented and independently reviewed: the first-run recovery HTTP adapter, shared typed service contract, and the existing setup upload/Pro restore destinations. The adapter only exposes a real injected service. An unavailable service retains the honest existing fallback; this milestone does not create simulated production restore behavior.

## Admission and operation access

- `@repo/setup/recovery` owns strict input and safe progress schemas. Upload admission requires an exact byte size from 1 byte through 16 GiB; the archive recovery key may be empty for plaintext archives. Pro admission canonicalizes its transient product key. Neither key appears in URLs or progress DTOs.
- Existing setup origin, signed CSRF, rate and first-user gates still apply to admission. Upload also requires the same origin, empty-instance admission and a matching active opaque operation cookie. The real service must serialize admission with first-user provisioning and hash the access token.
- Setup status issues the host-only, HttpOnly, Strict recovery cookie before admission, allowing a lost admission response to be recovered. Its `/_core/setup` path preserves the capability across setup CSRF refreshes. Operation status refreshes its two-hour lifetime. Status and cancellation remain accessible to that browser during maintenance and after account restoration.
- Only the exact POST recovery cancellation route bypasses maintenance writer tracking, preventing cancellation from waiting on itself. Other writes remain closed. Cancellation displays the actual service outcome if commit has become irreversible.
- Begin must return admission before long maintenance work; upload must consume and validate the complete exact-size stream, then return before maintenance drain/promotion. The injected service owns subsequent async work and durable reconciliation.

## Streaming and UI behavior

The HTTP upload consumes an unbuffered octet stream through a byte-counting transform, rejects shorter/longer bodies and cancels on disconnection. A bounded two-hour receipt deadline is granted only after origin, cookie and admitted-operation checks. Ordinary request bodies retain their existing configured receipt deadline, independently from unchanged header/socket idle limits. Review reproduced a hijacked-proxy gap: Fastify ignored its normal send path before upstream headers. Expiry now destroys hijacked raw requests and cancels the upstream; a real trickling proxy regression failed before repair and passed afterward. A completed body clears the deadline before slower handler work.

The existing setup layout and controls now accept a File body directly, read only the small recovery-key JSON file, show progress, poll, cancel, recover uncertain admission outcomes and link to original-account sign-in after success. Secrets stay in transient input/request data, outside local storage and query caches. Confirmed admission clears sensitive fields; known failures retain the draft. A shared pending status request and one replaceable timer prevent duplicate polling loops. Action versions reject stale pre-upload/cancel progress. Setup-access refresh reports safe errors and preserves the selected draft. Pro guidance explains that moving instances requires revoking the previous instance and using a new unused key from the same Pro account.

## Validation and boundary

- Native HTTP/setup/proxy/maintenance suite: 25 passed, independently rerun by the HTTP reviewer; includes the red/green raw-proxy timeout regression, streaming before EOF, exact sizes, disconnects, authenticated deadline extension, completed-body cleanup, CSRF/origin/cookie gates, expired setup tokens, maintenance cancellation and fixed safe errors.
- Existing setup plus new recovery component suites: 31 tests (11 recovery cases), including real existing input/button controls, File request bodies, secret handling, unknown outcomes, access loss, cancel-vs-commit, retry polling, deduplicated status reads, stale-progress rejection and refresh failures.
- Server and web typechecks and the server build passed. A concurrent auth test mismatch was corrected by its owner before the final successful web check.
- Scoped Biome check: zero findings. React Doctor remained at 71 with the same five pre-existing branch-wide warnings (setup redirects, business-logo lookup, recovery-download URL cleanup, setup response parsing), and no warnings in the new recovery modules. No rules were suppressed.

HTTP/security and UI reviews approved this slice. Real recovery service composition, native restore end-to-end verification and browser-level visual exercise are separate integration work; component tests and the injected service fixture do not establish those outcomes.
