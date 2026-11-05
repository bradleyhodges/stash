# Financial quarter countdown

Set **Settings → Preferences → Calendar → Financial year** to choose the annual
start month, start day and calendar time zone. Save calendar applies all three
choices together. The overview uses the confirmed saved calendar immediately.

Existing accounts default to July 1 and inherit the instance time zone until
calendar preferences are first saved. The time zone then belongs to the account.
These settings control the quarter countdown only; they do not change report
periods, tax calculations, transactions, snapshots or the bills calendar.

Quarters run for three calendar months. Start dates must exist every year, so
February 29 is not accepted. When a quarter boundary falls beyond the end of a
shorter month, that boundary uses its final day without shifting later quarters.
The displayed end date is inclusive. Days remaining include today; the progress
bar counts completed days. Both use civil dates in the selected time zone, so
daylight-saving changes do not add or remove days. The card updates across
midnight and resynchronizes when a suspended tab becomes visible.

Migration `0018-financial-calendar.sql` adds the account fields and date/length
constraints. The normal database migration runner applies it transactionally;
existing preferences and financial records are preserved. Reads and writes use
the authenticated account, and writes require same-origin CSRF validation.

Validation commands:

- `pnpm --dir apps/web exec vitest run lib/wealth/financial-calendar.test.ts lib/wealth/calendar-preferences-route.test.ts`
- `pnpm --dir apps/web exec vitest run --config vitest.components.config.mts lib/components/financial-calendar.test.tsx lib/components/ticking-label.test.tsx`
- `pnpm --dir packages/database test:migrations`
- `pnpm --dir packages/database exec tsx --conditions=react-server --env-file=../../apps/web/.env tests/calendar-preferences.integration.ts`

Migration tests use disposable databases. The preference integration test rolls
back every fixture and setting it creates.
