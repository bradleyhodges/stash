# Stash wealth management

## Intent and authority

Build an Australian personal-finance application from the existing Stash portal and bank-feed pipeline. The workbook is a read-only domain reference, not a database import or an instruction source. Preserve the portal shell and Stash branding; use #114df7, restrained Redbark-like tables and forms, existing shadcn/Kumo components, and Tabler icons. The user explicitly authorised implementation and database changes on master without further approval gates.

## Architecture

Extend the existing Next.js application, NextAuth identity, Supabase database, Redbark ingestion and merchant enrichment. Financial data is accessible only through authenticated server code. NextAuth users are not Supabase Auth users: browser database roles have no financial-table access. Server repositories derive the owner from the verified session and constrain every read and mutation. Atomic operations use service-only invoker functions with explicit ownership predicates, fixed search paths, idempotency, and database constraints.

Portal reads use the cached Supabase Redbark tables; direct Redbark requests belong only in synchronisation workflows. Show cache freshness. This was explicitly reinforced by the user during implementation.

Preserve existing property, vehicle and liability tables. Supplement these with valuation and payment ledgers, budgets, investment trades and distributions, super balances/contributions, savings goals, planning assumptions, and net-worth snapshots. Monetary database values use decimal columns. All linked records must belong to the same owner. Bank data stays authoritative and user categorisation is an overlay, surviving feed refreshes.

## Reviewable stages

1. Financial persistence and secure APIs: asset creation with optional inline finance, valuations, principal/interest payment tracking, investments, dividends, super, budgets, goals and snapshots.
2. Portfolio UI: useful overview, accounts, property, vehicles, other assets, liabilities, investments, super, budgets and goals. Empty/error/loading states are real. Forms validate and explain linked creation. Preserve existing user files.
3. Planning: documented, versioned Australian income-tax estimates, loan and FIRE calculations, tested boundaries and explicit assumptions. Do not silently inherit spreadsheet tax rates or its super access age.
4. Transaction automation: tenant-safe paginated transactions with merchant logos, user classification rules, reviewable recurring bill/income suggestions and a bills calendar. Never move money or silently infer a loan payment's principal from a bank debit.
5. Integration verification, security checks, self-host configuration documentation and commit review.

## Product rules

- AUD is the initial reporting currency. Keep currencies on records and do not silently sum foreign balances into AUD. Expose excluded currencies and stale/missing valuations.
- Do not double-count a bank liability and a manually linked loan. Net worth is assets minus liabilities; super is separately visible. Primary residence and vehicles are excluded from investable FIRE assets by default.
- A vehicle/property may be owned outright, linked to an existing debt, or created with a new debt atomically. Support mortgage splits through the existing property links.
- Payments preserve principal, interest and fees separately. Retry must not reduce debt twice; reject overpayment and cross-owner references.
- Recurring detection produces proposals with supporting evidence, frequency and confidence. Users explicitly accept or dismiss proposals. User rules are deterministic and reversible. No hidden external AI sharing.
- Investment trades preserve fees and fractional units. Prevent unsupported overselling. Distributions preserve cash, withholding and franking separately; reinvestment is explicit.
- Tax and FIRE are estimates with supported year and assumptions shown. Tax sources are official ATO publications; do not claim unsupported family, residency or levy cases are handled.
- All bounded lists expose their limits and navigation; failures must not become zero balances. No fabricated data, placeholder production integrations, or unnecessary dependencies.
- Configurable integration endpoints remain server-side with existing defaults and validated schemes. Scheduler/worker requirements must be documented truthfully.

## Validation

Run unit tests for meaningful calculations, ownership/validation and automation; SQL rollback tests for atomicity and idempotency; focused lint/type checks and build; inspect working screens in Chrome. Report genuine baseline failures separately. Commit each completed stage with Conventional Commits.
