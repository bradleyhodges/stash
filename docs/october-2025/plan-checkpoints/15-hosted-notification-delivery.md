# Hosted uptime delivery — 2026-11-02

This supersedes checkpoint14's sender/configuration blocker. The preceding goal
turn made progress through source repairs and acceptance. This continuation found
additional authoritative account evidence and deployed the remaining service.

## Verified configuration and deployment

- The existing signed-in Resend account `usestash` shows `pro.usestash.net` verified
  and ready to send. Its existing sending-only key is valid for all account domains;
  the Pro application's saved key matches that credential. No new account, key,
  mailbox, permission expansion or domain verification was created.
- Official Resend documentation confirms any from-address on a verified domain
  is valid. Configured `alerts@pro.usestash.net` explicitly in the private worker.
- Deployed `stash-pro-notifications` in Cloudflare account
  `665f3b6d58892332c3d5e9968d6e9a97`, version
  `d3be0d79-6700-411e-b300-08ac37aaa083`.
- Uploaded only its six required credential/policy values from a private temporary
  JSON file, removed afterward. No secret value entered logs or Git. The policy
  includes the existing additional-instance seat prices.
- The minute cron is registered. Live readback confirms provider/policy/database
  bindings, sender, observability, workers.dev disabled and previews disabled.
  The config has no public routes.
- Added only the heartbeat `NOTIFICATIONS` service binding, inheriting all existing
  bindings. Exact pre/post comparison confirms compatibility, placement, usage,
  logging/observability, rate limits, secrets and schedule preserved. Heartbeat
  version `27031ef8-4024-48d3-8543-b0d56e8a7780` has a successful scheduled run with
  no logs/exceptions. Source Wrangler config includes the binding for future deploys.
- Production source and delivery queues were both empty before enabling the binding.
  No migrations or customer/account/incident records were created or changed.

## Provider verification

The actual provider adapter used the verified key/sender for one synthetic event
to Resend's official `delivered+stash-uptime@resend.dev` simulation address. It was
acknowledged, and replaying the same immutable request returned the same provider
ID: `01a19b8f-5f07-77d9-87c6-2eda5287a969`. The signed-in dashboard reports that
simulation as `delivered`. No real recipient or customer data was used.

The private adapter/heartbeat configs pass scoped Biome and dry-run bundles. The
21 notification unit, SQL and native workerd cases from checkpoint14 remain the
source acceptance evidence; this slice changes deployment config/docs only.

## Final verification — complete

- The new worker's first observed minute invocation succeeded, on the deployed
  version, with zero logs/exceptions (470 ms wall / 7 ms CPU). Scheduled timestamp
  1793611454912. Propagation took about five minutes, within Cloudflare's documented
  15-minute window. Heartbeat also succeeded. Both owned live tails were closed.
- Root image rebuild at `ae4e2000` passed, log `.codex-docker-final-build.log`.
  It includes the final currency fixes and concurrent Overview changes. Image config:
  `sha256:33e2ca6302e034e7818faf63ee00d5e20cac291bc12733f4647021aa1ed95fa9`;
  manifest list `sha256:003bb195261c244902dd945105d0feb21aa42217ab193457497ba55e95c3bb5f`.
- `node docker/smoke.mjs stash:october-platform` passed all four phases on this exact
  image: startup/roles/routes, native encrypted backup/download/web restart, persistent
  restart, and streamed encrypted restore/data/files/original-password login/old-cookie
  rejection/restart. Log `.codex-docker-final-smoke.log`; disposable resources removed.
- Pro configuration/docs committed as `77fc8c2 feat(workers): enable private hosted
  uptime email delivery`. No other Pro edits included. The provider verification tab
  was closed; the user's local development instance remains running.
- Final database readback still has zero source-notification and delivery records.
  The backup bucket remains private, with no per-bucket size/MIME overrides. No
  customer fixture, real recipient, new account, live migration or data reset was used.
- Concurrent Overview's focused calculation suite also passes all 18 tests, in
  addition to the 35 affected component checks and web typecheck from checkpoint14.

Every source-plan row is accounted for in checkpoint14; its only unfinished row,
hosted uptime delivery, is now implemented, provisioned and verified as above.
The final image/build and focused acceptance cover the later currency/Overview
changes. No required implementation work remains. `open-matching.md` is excluded.
