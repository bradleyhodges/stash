# React Doctor security review, 18 October 2026

## Outcome

Reviewed the three requested rules, including all 66 reported locations. No application vulnerability was established by these matches. No rules, paths, or severities were suppressed, and generated artifacts were preserved. The scanner still reports these findings; this is an evidence-backed rejection of the reported application risks, not a claim that the diagnostics disappeared.

Added `packages/auth/tests/jwt.test.cjs` to exercise the installed NextAuth session decoder and request-token reader. It verifies a valid session round trip, rejection of an unsigned forged token, and rejection of a token encrypted with another key. These tests cover the installed default decoder; they do not exercise a deployed login or prove the absence of unrelated authentication vulnerabilities.

## Method and coverage

- Read the supplied diagnostics and all three rule text files. That diagnostics file is a flat array without `fixGroupId`, so no group identifiers were available. Grouped repeated matches by mapped source and behavior instead.
- Fetched each supplied rule URL with redirect following and both `Cache-Control: no-cache` and `Pragma: no-cache`. Also fetched the canonical Markdown recipes and local-triage playbook with `Cache-Control: no-cache`.
- The recipes identify rule set `oxlint-plugin-react-doctor 0.9.3`; exact release parity with the installed scanner could not be established. Also checked each rule with `react-doctor@0.9.18 rules explain`.
- Ran `npx --yes react-doctor@latest --verbose` from the repository root. It resolved to 0.9.18, scanned 1,350 files, reported 546 issues and score 41/100, and exited 1. The three requested rule counts remained 6, 3, and 57.
- Read every reported file at its diagnostic location. Mapped all 48 reported JavaScript locations with available source maps to their original sources; inspected 15 browser bundles directly and parsed the three reported source-map files.
- `apps/web/next.config.ts` selects `process.env.STASH_NEXT_DIST_DIR || ".next"`. All 66 findings are in the generated `.next-design-review` output. None of that output is tracked. The repository already ignores `**/.next-*/`; React Doctor nevertheless scanned this directory. Changing the ignore list would conceal the symptoms without correcting detection.

## Secret shipped in browser artifact: 6 locations

A real private credential delivered to browsers would let someone copy it and use the associated service privileges. That would require prompt revocation/rotation as well as removing it from browser output.

The three JavaScript matches map to `jose@4.15.9/dist/node/cjs/key/import.js:24`: the literal `-----BEGIN PRIVATE KEY-----` checks the format of an input string. There is no private-key body in the matched value. The three source-map matches are a Supabase type comment warning against assigning the `service_role` role. A role name in documentation is not a credential.

All six files are under `server/chunks`, rather than browser static output. The canonical rule says server build output is skipped and requires an actual credential value. Both applicability checks fail here. Outcome: **Rejected**. No credential rotation is justified by these six matches.

## JWT verified with none: 3 locations

Accepting unsigned session tokens would allow someone to invent a user identity and potentially access that user's data. This would be a critical authentication failure.

All three matches map to `jose@4.15.9/dist/node/cjs/jwt/unsecured.js:11`, an unsigned-token **encoder**. Its presence in a dependency bundle does not show that the application accepts unsigned sessions. Searching application and package TypeScript found no `UnsecuredJWT` use. `packages/auth/index.ts` configures CredentialsProvider and the default NextAuth JWT session strategy, with no custom encode/decode override and an environment-supplied secret. The installed NextAuth encoder uses `dir` and `A256GCM`; its decoder calls `jwtDecrypt`.

The regression tests demonstrate that the installed decoder rejects an unsigned token and that `getToken` returns null for the forged bearer token. Outcome: **Rejected**. Replacing the encrypted-session flow with the recipe's example RS256 signature verifier would change the protocol without fixing a demonstrated defect.

## Weak cryptography: 57 locations

Predictable password-reset tokens or authentication nonces can be guessed; weak signature checks can allow forged requests. Random animation values and internal labels do not need that protection. Minifying many modules onto one line puts harmless randomness near unrelated security words, which can trigger this rule's surrounding-text heuristic.

The canonical recipe excludes generated/build files and exempts randomness used for non-secret identifiers. All 57 locations are generated output. Source-map tracing found:

| Original behavior                                                       | Locations with source maps | Assessment                                                              |
| ----------------------------------------------------------------------- | -------------------------: | ----------------------------------------------------------------------- |
| Postgres prepared-statement names                                       |                         15 | Query labels, not database credentials                                  |
| Zod generated names                                                     |                          9 | Internal generated identifiers, not access tokens                       |
| OpenTelemetry trace/span IDs                                            |                          6 | Observability correlation, not authentication                           |
| OAuth 1 nonce helper                                                    |                          2 | Uses Math.random; dormant with the configured credentials-only provider |
| Chart loading animation                                                 |                          2 | Display values, not secrets                                             |
| ECharts class identifiers                                               |                          2 | Internal class labels                                                   |
| Redux action identifiers                                                |                          2 | Internal action names                                                   |
| Haptic audio, progress animation, scrolling-text IDs, Sentry randomness |                          4 | Sound, animation, UI identification, and observability                  |

The remaining 15 browser bundles have no adjacent source maps. Their exact reported snippets implement Redux action names (3), polyfill symbols (1), chart loading animation (2), Next router cache-busting (1), Zod generated names (3), Sentry replay sampling (1), ECharts class labels (2), progress animation (1), and haptic audio (1).

The OAuth helper deserves a specific boundary: its weak randomness is unsuitable for a security nonce if OAuth 1 is enabled. The configured provider is CredentialsProvider, and `next-auth/core/lib/oauth/client-legacy.js` owns the OAuth 1 call path. No OAuth provider is configured. Revisit this dependency before enabling OAuth 1; do not describe the helper itself as cryptographically safe.

Outcome: **Rejected as current application security failures**, with the dormant OAuth dependency limitation recorded. No cryptography migration or mass application rewrite was warranted. The code-owner approval gate for a broad migration was not reached.

## Follow-up

The full scan is still failing. React Doctor needs to recognize this custom Next build output and distinguish key-format markers, role-name documentation, unsigned-token encoders, and non-secret randomness from the security failures described by its recipes. Keep the rules enabled. This review did not modify, remove, or exclude any generated output to make the counts fall.

The newer full scan reports 546 total occurrences, including the 66 reviewed here; 480 other occurrences remain unreviewed. Counts differ from the supplied 519-occurrence report because this was a fresh scan with the latest scanner and its full workspace selection, not because of application fixes.

Priorities for the next pass:

1. Review the 32 `artifact-env-leak` errors against the same server/browser evidence boundary before assuming exposure.
2. Review correctness errors involving browser globals during server rendering, side effects in state updaters, animation during rendering, and hydration branching.
3. Address accessibility labels and keyboard interaction, then network failure handling and resource cleanup.
4. Plan complexity and component-export work separately. The fresh scan reports 56 high-complexity occurrences and 83 component-export occurrences, rather than the supplied report's file counts. Validate one representative source fix and obtain code-owner sign-off before any migration across the rest.

No other findings were changed in this pass.

## Final validation

- `node --test packages/auth/tests/jwt.test.cjs`: 3 tests passed.
- `pnpm exec biome check packages/auth/tests/jwt.test.cjs`: passed.
- `git diff --check`: passed.
- `npx --yes react-doctor@latest --verbose --yes --json-out C:\Users\bradley\AppData\Local\Temp\stash-react-doctor-final.json`: 0.9.18, 1,350 files, 546 findings, score 41/100, exit 1. Target counts unchanged. No new diagnostic compared with the initial 0.9.18 full scan.
- `pnpm --filter @repo/auth typecheck`: blocked by TS5102 in the existing tsconfig (`baseUrl` was removed). No TypeScript configuration was changed by this pass.
- Production build and deployed login check: not run; no production application code changed. Token checks exercise the actual installed library locally.

## Final pass: environment artifact review

The complete remaining-items pass additionally reviewed all 32 `artifact-env-leak` locations. The canonical recipe was fetched again with `Cache-Control: no-cache` and `Pragma: no-cache`. It applies to browser-delivered artifacts and explicitly excludes server build output.

All 16 JavaScript locations map to `packages/database/transaction.ts:18`, the runtime read `process.env.DATABASE_URL`. All 16 associated source maps contain that server module. The module imports `server-only`; the generated JavaScript still reads the environment at runtime rather than containing a substituted connection string. All 32 locations are beneath `.next-design-review/server/chunks`, including the SSR chunk. This is a server configuration read, not evidence of a browser environment dump. Outcome: **Rejected**, with no suppression or generated-file deletion.

A real browser-delivered database credential could let someone access the database directly and would require immediate removal and rotation. Renaming this valid server variable or changing the database connection would not fix the reported pattern and would break server operations. This review does not claim to audit an externally deployed site.

All 98 artifact locations across the four security rules were read again; the audit records a SHA-256 hash and available original source location for each artifact in `react-doctor-pass-4-artifacts.json`. The prior 66 source-mapping assessments still apply. The installed authentication decoder's three regression tests passed again, including unsigned-token rejection and wrong-key rejection. Generated findings remain visible to React Doctor; none were silenced.
