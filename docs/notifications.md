# Notifications and application settings

Stash supports email, web push, Discord channel webhooks and SMS through Twilio. Global providers and personal event selections default to disabled. Rendering a preview, loading a page or saving preferences never sends a message directly; core's internal Notifications job processes the durable delivery queue.

## Setup

1. Start the combined app and PostgreSQL containers using the [self-hosting instructions](self-hosting.md). Core applies migrations before opening dynamic traffic. Complete first-run setup to create the administrator; existing administrator roles are preserved on upgrade. Subsequent role changes use the admin Users screen.
2. Keep the stable `STASH_ENCRYPTION_KEY` supplied to the application container. Core and Next use the same 64-character hexadecimal encoding of 32 random bytes for Stripe and instance settings; changing it without migrating ciphertext makes saved credentials unreadable. The provided Compose file supplies a restricted `DATABASE_URL` and a separate core-only `MIGRATION_DATABASE_URL`. Custom deployments may supply the runtime URL through `STASH_DATABASE_URL_FILE` instead.
3. Open **Application settings** from the account menu. Set the application origin, instance name, default time zone and digest day/hour. Enable the monthly digest to allow opted-in users to receive it.
4. Configure the desired providers below, then enable them. Credentials are write-only and encrypted with AES-256-GCM, bound to their purpose and owner. A blank replacement field preserves the saved credential. An administrator can explicitly clear supported credentials.
5. Each user opens **Notifications**, selects events and supplies their destinations. Web push additionally requires that user to register each browser. The browser permission request only appears after an explicit click. A user can remove individual devices; there is a ten-device limit per account.
6. In **Application settings > Jobs**, confirm that **Notifications** is enabled. Its initial schedule is `*/5 * * * *` in UTC; administrators can edit its schedule/timezone, request a run, cancel work and inspect history. Core executes the persisted request internally after migrations and while ready. No external scheduler, HTTP cron route or bearer cron secret is required. Notification Activity records individual delivery outcomes.

| Provider | Administrator configuration | Personal configuration |
| --- | --- | --- |
| Email | Verified Resend sender and API key; optional `STASH_NOTIFY_EMAIL_RESEND_API_KEY` override | Event selections; destination is the account email |
| Web push | Generate VAPID keys once and set a contact email | Register browser, select events, manage devices |
| Discord | Enable the channel | Save a Discord channel webhook and select events |
| SMS | Twilio account SID, auth token and sending number | International-format mobile number and event selections |

Keep existing VAPID keys to preserve registered devices. Browser push requires a secure origin and a supported push service (Chrome/FCM, Firefox, Apple or Windows). The service worker uses the dedicated `/push/` scope so it does not take over the application cache. Provider credentials must be provisioned for the deployed environment; successful builds and fixture tests do not prove live delivery.

## Events and digest

- **Monthly digest:** one previous-month review per selected channel, available by email or as a generic push reminder when the instance digest is enabled. New installations default to the second day at 18:00 in the user's time zone; upgrades preserve the previous schedule. The HTML email shows recorded net wealth, a month-end change when comparable complete snapshots exist, total posted spending, three categories, three merchants and three larger expenses. Preview any completed month at `/settings/notifications/digest` without sending it.
- **Upcoming bills:** a daily reminder when planned recurring expenses fall within the selected lead time. It uses budget dates and recurrence anchors, including month-end/leap-day handling; it does not claim to know whether a bill was paid.
- **Large purchases:** a daily reminder for the previous Perth reporting day's posted AUD expenses above the user's threshold. It uses cached receipts, so late provider arrivals after that reporting window can be missed. It is not a real-time bank alert.
- **Stash Pro issues:** administrators may explicitly opt in per channel to licensing/connectivity notices. Core's hourly entitlement check queues fixed, non-sensitive notices; recipient roles and preferences are checked again before delivery. These instance notices are separate from hosted Pro account uptime alerts.

All financial reporting uses cached bank rows and recorded wealth snapshots. There are no Redbark or Stripe calls during a digest read. Manual classifications override the first applicable enabled rule, which overrides the bank category. Transfers, pending entries and refunds are excluded from spending; Stripe receipts are not added to bank spending. The digest is a spending view, not net cash flow. Unsupported/foreign amounts and missing snapshots remain explicit; they are never silently presented as converted AUD or fabricated wealth changes. Reporting dates use Australia/Perth independently of the delivery time zone.

Financial highlights appear only in the opted-in email. Push, SMS and Discord use generic messages linking back to the authenticated portal. Discord role mentions require an explicit configured role and the mentions switch; automatic mention parsing is always disabled. Administrators can configure the bot name, avatar and thread ID. Preview responses are private/no-store with a sandboxed content security policy, and merchant text is escaped in HTML and plain text.

## Access and delivery guarantees

Role checks run on the server against current database roles. Personal endpoints cannot change roles. All admin settings and role mutations serialize against the settings row, recheck the acting administrator and prevent removal of the last administrator. Settings use version checks to reject stale edits, and significant admin changes produce an audit record. Browser database roles cannot access the private notification tables or credentials directly.

Deliveries have durable deduplication keys, exclusive expiring leases and at most four attempts. Provider acceptance is recorded as **accepted**, not proof that a user received or read a message. Explicit rate limits can retry; network failures, interrupted sends and ambiguous provider failures become **uncertain**, avoiding duplicate paid messages. Expired push endpoints are removed while delivery history remains. Failed or uncertain records are visible in Activity; they are not silently retried. Test sends are limited to one per account per ten minutes; non-digest queues are capped at twenty per channel per day.

Each run schedules at most three users and attempts four deliveries, with a work deadline and time reserved to persist outcomes. Users are scheduled at most hourly. Larger installations need capacity monitoring: the per-run limits can delay notifications as the user/device count grows. Terminal delivery records are retained for ninety days and admin audit records for one year; cleanup is bounded per run. Administrator Activity shows job health and safe error codes, without raw provider responses or message payloads.

## Repository map and verification

| Concern | Source |
| --- | --- |
| Input validation and provider URL allowlists | `packages/notifications/schemas.ts` |
| Role/settings transactions and ownership | `packages/notifications/repository/settings.ts` |
| Durable enqueue, claims, completion and retention | `packages/notifications/repository/delivery.ts` |
| Cached classification and monthly calculations | `packages/notifications/repository/spending.ts`, `digest.ts` |
| Scheduling and provider dispatch | `packages/notifications/worker.ts`, `transport.ts` |
| Email layout and sending | `packages/email/templates/notification.tsx`, `notification.tsx` |
| Personal/admin screens and previews | `apps/web/app/components/notifications/` |
| Authenticated personal APIs and internal job | `apps/web/lib/notifications/api.ts`, `apps/server/src/jobs/domain.ts` |
| Pro issue reporting | `apps/server/src/services/notifications/pro-issues.ts`, `packages/notifications/pro-issues.ts` |

Run `pnpm --filter web exec vitest run lib/notifications`, `pnpm --filter server test`, `pnpm --filter web typecheck`, `pnpm --filter server typecheck` and `pnpm --filter @repo/notifications typecheck`. The database guide documents `tests/notifications.integration.ts`: it compares the cached digest and rolls back fixtures for roles, isolation, optimistic versions, subscription ownership and delivery leases. Core's `tests/notifications/pro-issues.integration.ts` uses a disposable database for role, preference and retry coverage. Neither suite sends a notification. Stop old app processes before upgrading the database; the instance configuration migration removes obsolete settings tables and their SQL function.

The server database role has explicit access policies; browsers have no database credentials. Repository queries enforce authenticated ownership, while migrations restrict schema and function privileges.
