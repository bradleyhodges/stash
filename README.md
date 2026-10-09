# Stash

Stash is an Australian personal wealth application built with Next.js, React, TypeScript, NextAuth and Supabase. The portal combines cached bank information with explicitly recorded assets, debts, investments and financial plans.

The browser reads authenticated Stash APIs backed by Supabase. Application queries and business rules live in TypeScript in the repository, with direct service-client reads and PostgreSQL transactions. The [database maintainer map](packages/database/README.md) points to each domain, including bank logos in `wealth/accounts.ts`. Bank-provider requests run in the separate API application's scheduled Redbark consumer. Refreshing a portal page reloads the saved cache; it does not refresh a bank connection.

## What is implemented

- Overview and accounts, with AUD totals, unavailable balances, excluded currencies and freshness indicators.
- Property, vehicles, other assets and liabilities, including outright ownership, linked finance, valuations and separate principal/interest/fee payment records.
- Manually recorded investments, trades, distributions, super balances/contributions, budgets and savings goals.
- Cached transactions, merchant logos, user classifications, deterministic rules, reviewable recurring suggestions and a bills calendar.
- Dedicated Income workspace for existing employment/employer records, linked rental agreements, receipt attribution and optional cached Stripe history. See [Stripe integration](docs/stripe-integration.md) for restricted-key permissions, encryption and scheduling.
- Salary tax, FIRE and loan scenarios, plus a separate manual FIFO scenario. Supported tax rules and calculation assumptions are in [Financial calculations](docs/finance-calculations.md).
- Admin/user roles, administrator-only application settings, opt-in email/web push/Discord/Twilio notifications and a monthly digest with a private preview. See [notifications](docs/notifications.md) for setup and delivery limits.
- Recorded net-worth history and a private scheduled job that captures available cached values once per Perth calendar day.

Prices and valuations are entered manually. Cached brokerage holdings and trades are not yet imported into the manual investment ledger. The FIFO tool is a scenario, not a portfolio tax report. The application does not convert foreign currencies, move money, import the reference workbook or infer a bank payment's principal and interest split.

## Database prerequisite

This implementation was verified against the existing Stash Supabase baseline. **The repository is not yet a verified fresh-install distribution.** Checked-in migrations extend existing `public."User"`, `user_redbark`, `property`, `vehicle`, `liability` and related types/functions, including `public.generate_ulid()`. Their complete original definitions are not captured by this migration sequence.

Before a fresh-install release, add a reviewed schema-only baseline migration containing the required tables, types, views, functions, extensions and grants. Then reproduce baseline → timestamp-ordered migrations → generated database types → rollback SQL tests → application checks against an empty isolated database. Do not replace the missing baseline with production data or guessed schemas.

For an existing installation, verify the target project's baseline and migration history first. Apply only pending files under [Supabase migrations](packages/setup/supabase/migrations), through the project's existing migration workflow. Existing real financial values are retained; the workbook was a read-only reference and was not imported. Database tests create synthetic records inside transactions and roll them back.

## Local development

The verification environment used Node.js **24.16.0** and pnpm **11.19.0**; the latter is pinned in `package.json`. Install the workspace dependencies from the repository root:

```powershell
pnpm install
```

Configure the existing database and application secrets before starting either app. The required shared variables are `AUTH_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and server-only `SUPABASE_SECRET_KEY`. Both applications also need server-only `DATABASE_URL` for atomic writes; the [database guide](packages/database/README.md#transactions) describes verified TLS and pooler configuration. Set `NEXTAUTH_URL` to the web application's public origin; the existing NextAuth warning remains when it is absent. Additional worker configuration, header-only cron authentication and checked-in schedules are documented in [Architecture and operations](docs/stash-architecture.md#configuration).

Run each app in its own terminal. The existing scripts use Portless and print the local URL:

```powershell
pnpm --filter web dev
```

```powershell
pnpm --filter api dev
```

Sign-in uses the existing application's `User` records and password format. A Supabase Auth user does not provision a Stash application user or authorize access to financial records.

## Verification

Run these from the repository root:

```powershell
pnpm --filter web test
pnpm --filter api test:redbark
pnpm --filter api test:stripe
node --conditions=react-server --test apps/api/tests/merchants/*.test.mjs
pnpm --filter web typecheck
pnpm --filter api typecheck
pnpm --filter @repo/design-system test
pnpm --filter @repo/design-system typecheck
```

Separate build directories avoid sharing output with a running development server:

```powershell
$env:STASH_NEXT_DIST_DIR = ".next-verify-income-ready"
pnpm --filter web exec next build
pnpm --filter api exec next build
Remove-Item Env:\STASH_NEXT_DIST_DIR
```

These commands exercise Next.js directly. The apps' `build` scripts also invoke the image-optimization prebuild hook. Do not infer that a passing direct build verifies that separate hook or every repository-wide lint rule.

Earlier verification recorded on 9 October 2026: **112 web tests across 16 files**, **72 API tests** (31 Redbark, 25 merchant and 16 Stripe), **31 design-system tests**, all three type checks and both isolated production builds passed. Both builds used `.next-verify-income-ready`. Eight rollback SQL suites passed against the existing project. Browser checks covered desktop dark dialogs, 390×844 mobile navigation, financed-vehicle and income forms, matching rules, keyboard scroll/focus and retained theme preferences. A live read-only Stripe import completed; repeating it retained the same 118 distinct cached transaction IDs. Recurring suggestions loaded successfully from 3,576 cached bank transactions after correcting oversized lookup URLs. Results and remaining release work are tracked in the [implementation plan](docs/superpowers/plans/2026-10-09-stash.md).

API migration and notification verification on 9 October 2026: **182 web tests** (153 unit/API and 29 component), web/API production builds and web/API/notification/email type checks passed. Both builds used `.next-verify-notifications`. Desktop settings and the 390×844 personal settings/digest preview were checked in Chrome. Six application-side rollback suites covered wealth, income, Stripe, transaction automation, provider queues and notifications. Notification tests cover authorization, ownership, stale versions, last-admin protection, delivery leases, privacy and rendering. No live email, SMS, Discord or push message was sent.

See [Architecture and operations](docs/stash-architecture.md) for the maintainer map, security boundaries, currency policy, worker status and SQL reproduction checks.
