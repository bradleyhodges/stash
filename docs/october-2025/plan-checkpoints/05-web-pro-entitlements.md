# Web Pro entitlement authority

The shared web branding now reads confirmed instance membership from core instead
of treating the legacy `instance_config.stash_pro_product_key` value as activation.
Fresh activation and restored installations therefore use the same authority as
the Pro settings, backups, market jobs, and logo contribution policy.

`GET /_core/pro/entitlements` uses the existing signed-session, restore-epoch and
current-user checks. Ordinary members can read only `{ confirmed, features }`;
the instance identifier, subscription details, issue diagnostics, product key,
credential and fingerprint are not returned. Responses are private/no-store.
The administrator status and activation APIs retain their existing permissions.

Confirmed identity and features come from the core service's durable last-confirmed
state even when a license check reports an issue. The browser query deduplicates
readers, bounds requests to ten seconds, polls once per minute, retains successful
data through transient failures, and removes it on 401/403. Successful activation
updates and invalidates this separate member cache. Next never reads private Pro
files, and the existing branding assets, layout and spacing are preserved.

## Consumer audit

- Pro settings already use the administrator core status and retain cached data on
  transient errors. Remote backup settings check the confirmed `remote_backups`
  feature, with authoritative enforcement in core.
- Market jobs check confirmed `market_data` and preserve explicit manual-provider
  environment values, including false and empty keys. The investment editor's Pro
  source remains an explicit saved preference; it does not grant remote access.
- Logo contribution eligibility already uses the confirmed core identity, including
  during an issue. These behaviors were not changed.
- Legacy database and environment product-key fields are not entitlement proof.
  Their retained schema/configuration declarations were not changed by this slice.

## Validation

- Endpoint authorization/redaction and existing Pro, backup and logo regressions:
  16 tests passed with the server's Node/tsx runner.
- Branding, shared-cache access loss/outage behavior, activation synchronization,
  and existing settings/layout component regressions: 18 tests passed.
- Server and web typechecks, server build, and scoped Biome checks passed.
- React Doctor against HEAD, including the new files: 100/100, zero new issues.
  The initial branch-wide scan also reported unrelated existing setup/recovery
  findings; they are outside this slice.
- Independent spec and quality review approved the slice with no actionable
  findings. The reviewer independently reran the endpoint test, all 18 UI tests,
  and both server/web typechecks. No deployment or live data mutation was performed.
