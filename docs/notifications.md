# Notifications and application settings

Stash supports email, web push, Discord channel webhooks and SMS through Twilio. Global providers and personal event selections default to disabled. Rendering a preview, loading a page or saving preferences never sends a message directly; the authenticated notification worker processes the durable delivery queue.

## Setup

1. Apply the three `2026100913…` notification migrations to the existing Stash baseline. They create private tables for roles, application settings, preferences, devices, audit records, deliveries and job health. No account is automatically promoted by a migration. Provision the first administrator through a trusted operator using the exact existing `User.id`; subsequent changes use the admin Users screen. Bradley was explicitly approved and provisioned as the initial administrator in the existing project.
2. Configure server-only `DATABASE_URL`, Supabase credentials and the same stable `STASH_INTEGRATION_ENCRYPTION_KEY` in web and API. The encryption key is a base64-encoded 32-byte key shared with Stripe; preserve it across deployments. Changing it without migrating ciphertext makes saved credentials unreadable.
3. Open **Application settings** from the account menu. Set the public application origin, notification title, default time zone and digest day/hour. The title labels notifications; it does not change portal branding.
4. Configure the desired providers below, then enable them. Credentials are write-only and encrypted with AES-256-GCM, bound to their purpose and owner. A blank replacement field preserves the saved credential. An administrator can explicitly clear supported credentials.
5. Each user opens **Notifications**, selects events and supplies their destinations. Web push additionally requires that user to register each browser. The browser permission request only appears after an explicit click. A user can remove individual devices; there is a ten-device limit per account.
6. Deploy `GET /cron/notifications` in the API app and schedule it every five minutes, as recorded in `apps/api/vercel.json`. Requests require `Authorization: Bearer <CRON_SECRET>`. The worker and settings screens expose delivery and job status. A checked-in cron expression does not prove that the scheduler is active.

| Provider | Administrator configuration | Personal configuration |
| --- | --- | --- |
| Email | Verified Resend sender and API key; `RESEND_TOKEN` is an optional server fallback | Event selections; destination is the account email |
| Web push | Generate VAPID keys once and set a contact email | Register browser, select events, manage devices |
| Discord | Enable the channel | Save a Discord channel webhook and select events |
| SMS | Twilio account SID, auth token and sending number | International-format mobile number and event selections |

Keep existing VAPID keys to preserve registered devices. Browser push requires a secure origin and a supported push service (Chrome/FCM, Firefox, Apple or Windows). The service worker uses the dedicated `/push/` scope so it does not take over the application cache. Provider credentials must be provisioned for the deployed environment; successful builds and fixture tests do not prove live delivery.

## Events and digest

- **Monthly digest:** one previous-month review per selected channel, available by email or as a generic push reminder. The default schedule is the second day at 09:00 in the user's time zone. The HTML email shows recorded net wealth, a month-end change when comparable complete snapshots exist, total posted spending, three categories, three merchants and three larger expenses. Preview any completed month at `/settings/notifications/digest` without sending it.
- **Upcoming bills:** a daily reminder when planned recurring expenses fall within the selected lead time. It uses budget dates and recurrence anchors, including month-end/leap-day handling; it does not claim to know whether a bill was paid.
- **Large purchases:** a daily reminder for the previous Perth reporting day's posted AUD expenses above the user's threshold. It uses cached receipts, so late provider arrivals after that reporting window can be missed. It is not a real-time bank alert.

All financial reporting uses cached bank rows and recorded wealth snapshots. There are no Redbark or Stripe calls during a digest read. Manual classifications override the first applicable enabled rule, which overrides the bank category. Transfers, pending entries and refunds are excluded from spending; Stripe receipts are not added to bank spending. The digest is a spending view, not net cash flow. Unsupported/foreign amounts and missing snapshots remain explicit; they are never silently presented as converted AUD or fabricated wealth changes. Reporting dates use Australia/Perth independently of the delivery time zone.

Financial highlights appear only in the opted-in email. Push, SMS and Discord use generic messages linking back to the authenticated portal. Discord mentions are disabled. Preview responses are private/no-store with a sandboxed content security policy, and merchant text is escaped in HTML and plain text.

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
| Authenticated APIs and cron | `apps/web/lib/notifications/api.ts`, `apps/api/app/cron/notifications/route.ts` |

Run `pnpm --filter web exec vitest run lib/notifications`, both application type checks, and `pnpm --filter @repo/notifications typecheck`. The database guide documents `tests/notifications.integration.ts`: it compares the cached digest and rolls back fixtures for roles, isolation, optimistic versions, subscription ownership and delivery leases. It never sends a notification. Older SQL functions remain during rolling upgrades; current application routes do not call them. Retire compatibility functions only after all deployed consumers have moved to this code.

The Supabase security advisor's “RLS enabled, no policy” informational result is intentional for service-only tables: browser grants are revoked and application queries enforce ownership. Existing unrelated function warnings require a separate baseline review; see [Supabase function search-path guidance](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable) and [public security-definer access guidance](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable).
