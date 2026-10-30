# Live worker runtime verification and repair

Verified 2026-10-30, after the current-source contract audit in `10-worker-contract-audit.md`. Earlier checkpoints saying that no worker deployment/schema provisioning had occurred are historical observations, not current status.

## Existing deployment evidence

- Cloudflare account `665f3b6d58892332c3d5e9968d6e9a97`, zone `14099af66a0d0c3dc851ca28b919f5d5`: all five requested domains point to their Stash workers. Required database secret names, rate-limit bindings and the logo ingest Images binding exist. Secret values were never printed.
- The heartbeat has a once-per-minute schedule. Supabase custom `stash_pro_schema_version` contains versions 1 and 2, applied 2026-10-29. The logo tables/RPC exist. Those migrations are not listed in the Supabase CLI migration history: do not replay them blindly.
- `stash_backup` is private; its bucket-specific size/MIME overrides are null. The project-wide upload limit was not verified. The application limit remains an upper bound, subject to Storage configuration.
- No notification jobs existed when checked. `NOTIFICATIONS` was absent. Hosted notification adapter implementation/provisioning is a separate slice.

## Reproduced defect and deployed fix

Public read-only checks initially returned 503 for all three Pro entitlement hosts and logo lookup. Direct calls using the already configured local Supabase service credentials returned the expected invalid-credential result and cache miss. Deployed module inspection showed the same source transport. Cloudflare logs showed heartbeat maintenance failing every minute.

Actual workerd reproduced `TypeError: Invalid redirect value`: `redirect: "error"` is not supported there. Five transport sites now use `manual`; existing status checks cancel/reject 3xx without forwarding credentials. The new real-runtime matrix covers Pro RPC, Storage JSON, streaming verification with native DigestStream, logo RPC and the private notification binding. The old setting failed all16 assertions; the corrected setting passed16/16, with related transport/maintenance tests23/23. Logo unit tests18/18 passed. Independent review approved the change.

Separate workers repository commit: `c83a7ab fix(workers): use supported redirect handling in native fetch`. Only the five sites, two prior assertions and new regression were committed. Extensive unrelated worker working-tree edits were preserved through an isolated Git index.

The fix was applied to the existing deployed modules with an equal-length replacement and matching source-map source-content update. Existing bindings were inherited; compatibility settings, observability, routes and schedules were preserved. This avoided deploying or overwriting unrelated local worker edits.

New deployment IDs:

- activation: `7a40f1e4fcb1457591f2e485962be631`
- entitlements: `3786918d6ced47c7a0d35e6703336189`
- heartbeat: `517cf8db45a34adfabc7ae41af22967f`
- brandimage: `05d96f41385346109d29b95ef0edd392`
- ingest: `1d34cb064bdd40c59bdbe9db446b7446`

Post-deployment read-only checks returned401 `invalid_credentials` on all three entitlement hosts with a synthetic nonexistent credential, and404 `not_found` for a nonexistent logo hash. The next heartbeat cron on the new version completed with outcome `ok`, after exceptions on the former version.

A controlled contribution of public `example.com` through IconHorse returned200 `stored`. Lookup then returned200 `image/webp`,314bytes and a SHA-256 ETag. This proves live provider retrieval, native Images normalization, PostgreSQL publication and cached lookup. No transaction, financial information, merchant-name alias, personal image or notification recipient was submitted. The normal logo expiration/pruning policy applies. An Images statistics403 did not prevent actual transforms.

## Remaining external checks

No real product key was activated/revoked, no paid account or Stripe record was fabricated, and no real customer's backup was replaced. Authenticated paid data/backup paths have source, native database and injected transport coverage; this audit does not claim a live paid-account end-to-end exercise. Brandfetch provider terms and requests were not verified here.

Supabase security advisors reported expected informational no-policy notices on private service tables, four existing mutable-search-path warnings (`generate_product_key` and three Stripe functions), and disabled leaked-password protection. None concerns the repaired transport; no unrelated auth/schema setting was changed. The upcoming notification migration needs its own review and advisor check.
